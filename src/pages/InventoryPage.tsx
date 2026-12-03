import React, { useCallback, useEffect, useState } from 'react';
import { Boxes, Plus, Search, SlidersHorizontal } from 'lucide-react';
import { EmptyState } from '../components/ui/EmptyState.tsx';
import { TableSkeleton } from '../components/ui/LoadingSkeleton.tsx';
import { Modal } from '../components/ui/Modal.tsx';
import { Pagination } from '../components/ui/Pagination.tsx';
import { SortableHeader } from '../components/ui/SortableHeader.tsx';
import { MovementTypeBadge, StockStatusBadge } from '../components/ui/StatusBadge.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { apiRequest, buildQuery, notifyDataChanged } from '../services/apiClient.ts';
import type {
  InventoryOverviewData,
  PaginatedResponse,
  StockMovement,
} from '../types/index.ts';
import { formatCurrency, formatDateTime, formatNumber } from '../utils/formatters.ts';

export function InventoryPage() {
  const { adminProfile } = useAuth();
  const { showToast } = useToast();
  const currency = adminProfile?.currency || 'PKR';
  const dateFormat = adminProfile?.dateFormat || 'DD-MM-YYYY';

  const [tab, setTab] = useState<'stock' | 'movements' | 'alerts'>('stock');
  const [overview, setOverview] = useState<InventoryOverviewData | null>(null);
  const [movements, setMovements] = useState<PaginatedResponse<StockMovement> | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [loadingMovements, setLoadingMovements] = useState(true);

  const [stockSearch, setStockSearch] = useState('');
  const [movSearch, setMovSearch] = useState('');
  const [movTypeFilter, setMovTypeFilter] = useState('all');
  const [movProductFilter, setMovProductFilter] = useState('all');
  const [movSortBy, setMovSortBy] = useState<'createdAt' | 'productName' | 'movementType' | 'quantity'>('createdAt');
  const [movSortOrder, setMovSortOrder] = useState<'asc' | 'desc'>('desc');
  const [movPage, setMovPage] = useState(1);

  const [adjustOpen, setAdjustOpen] = useState(false);
  const [adjProductId, setAdjProductId] = useState('');
  const [adjType, setAdjType] = useState<'IN' | 'OUT' | 'ADJUSTMENT'>('IN');
  const [adjQuantity, setAdjQuantity] = useState('1');
  const [adjReason, setAdjReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoadingOverview(true);
    try {
      const data = await apiRequest<InventoryOverviewData>('/api/inventory/overview');
      setOverview(data);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load inventory overview.', 'error');
    } finally {
      setLoadingOverview(false);
    }
  }, [showToast]);

  const loadMovements = useCallback(async () => {
    setLoadingMovements(true);
    try {
      const qs = buildQuery({
        search: movSearch,
        movementType: movTypeFilter,
        productId: movProductFilter,
        sortBy: movSortBy,
        sortOrder: movSortOrder,
        page: movPage,
        limit: 15,
      });
      const data = await apiRequest<PaginatedResponse<StockMovement>>(
        `/api/inventory/movements${qs}`
      );
      setMovements(data);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load stock movements.', 'error');
    } finally {
      setLoadingMovements(false);
    }
  }, [movSearch, movTypeFilter, movProductFilter, movSortBy, movSortOrder, movPage, showToast]);

  const handleSortMovements = (field: 'createdAt' | 'productName' | 'movementType' | 'quantity') => {
    setMovPage(1);
    if (movSortBy === field) {
      setMovSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setMovSortBy(field);
      setMovSortOrder(field === 'productName' || field === 'movementType' ? 'asc' : 'desc');
    }
  };

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadMovements();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [loadMovements]);

  const openAdjustModal = (presetProductId?: string) => {
    const prodId = presetProductId || overview?.items[0]?.id || '';
    const prod = overview?.items.find((p) => p.id === prodId);
    setAdjProductId(prodId);
    setAdjType('IN');
    setAdjQuantity(prod ? '10' : '1');
    setAdjReason('');
    setAdjustOpen(true);
  };

  const selectedProduct = overview?.items.find((p) => p.id === adjProductId);

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjProductId) {
      showToast('Please select a product.', 'error');
      return;
    }
    const qty = Number(adjQuantity);
    if (!Number.isInteger(qty) || qty < 0) {
      showToast('Quantity must be a non-negative whole number.', 'error');
      return;
    }
    if (adjType !== 'ADJUSTMENT' && qty <= 0) {
      showToast('Incoming or outgoing quantity must be at least 1.', 'error');
      return;
    }
    if (adjType === 'OUT' && selectedProduct && qty > selectedProduct.quantity) {
      showToast(
        `Cannot remove ${qty} units. Only ${selectedProduct.quantity} unit(s) in stock.`,
        'error'
      );
      return;
    }

    setSubmitting(true);
    try {
      await apiRequest('/api/inventory/adjust', {
        method: 'POST',
        body: JSON.stringify({
          productId: adjProductId,
          movementType: adjType,
          quantity: qty,
          reason: adjReason.trim(),
        }),
      });
      showToast('Stock level adjusted and movement logged.', 'success');
      setAdjustOpen(false);
      notifyDataChanged();
      await Promise.all([loadOverview(), loadMovements()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to adjust stock.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const filteredStock = (overview?.items || []).filter((item) => {
    const q = stockSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      item.sku.toLowerCase().includes(q) ||
      (item.categoryName || '').toLowerCase().includes(q)
    );
  });

  const alertItems = [
    ...(overview?.outOfStockItems || []),
    ...(overview?.lowStockItems || []),
  ];

  return (
    <div className="space-y-6">
      {/* Valuation & Stock Summary Strip */}
      {overview && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-semibold text-slate-500">Total Units on Hand</p>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
              {formatNumber(overview.summary.totalUnits)}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">Across {overview.summary.totalSkus} SKUs</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-semibold text-slate-500">Cost Valuation</p>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
              {formatCurrency(overview.summary.totalValuationCost, currency)}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">At purchase cost</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-semibold text-slate-500">Retail Valuation</p>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-emerald-700">
              {formatCurrency(overview.summary.totalValuationRetail, currency)}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">At selling price</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-semibold text-slate-500">Low Stock Alerts</p>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-amber-600">
              {overview.summary.lowStockCount}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">Needs restock soon</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-semibold text-slate-500">Out of Stock</p>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-red-600">
              {overview.summary.outOfStockCount}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">Zero available units</p>
          </div>
        </div>
      )}

      {/* Tabs + Action */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex max-w-full flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setTab('stock')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === 'stock'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Current Stock
          </button>
          <button
            type="button"
            onClick={() => setTab('movements')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === 'movements'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Stock Movement History
          </button>
          <button
            type="button"
            onClick={() => setTab('alerts')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === 'alerts'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Low & Out-of-Stock ({alertItems.length})
          </button>
        </div>

        <button
          type="button"
          onClick={() => openAdjustModal()}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap"
        >
          <SlidersHorizontal className="h-4 w-4" />
          Adjust Stock
        </button>
      </div>

      {/* Tab Content */}
      {tab === 'stock' && (
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-100 px-5 py-3.5">
            <div className="relative max-w-sm">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={stockSearch}
                onChange={(e) => setStockSearch(e.target.value)}
                placeholder="Filter current stock by name, SKU, category..."
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>
          {loadingOverview ? (
            <TableSkeleton rows={7} cols={6} />
          ) : filteredStock.length === 0 ? (
            <EmptyState
              icon={<Boxes className="h-6 w-6" />}
              title="No matching stock items"
              description="Adjust your filter or add products to track inventory levels."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-5 py-3">Product & SKU</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3 text-right">On Hand</th>
                    <th className="px-4 py-3 text-right">Min Level</th>
                    <th className="px-4 py-3 text-right">Stock Value (Cost)</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStock.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3">
                        <p className="font-semibold text-slate-900">{item.name}</p>
                        <p className="font-mono text-xs text-slate-500">{item.sku}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{item.categoryName}</td>
                      <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-slate-900">
                        {item.quantity}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">
                        {item.minStockLevel}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-800">
                        {formatCurrency(item.quantity * Number(item.purchasePrice), currency)}
                      </td>
                      <td className="px-4 py-3">
                        <StockStatusBadge
                          quantity={item.quantity}
                          minStockLevel={item.minStockLevel}
                        />
                      </td>
                      <td className="px-5 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openAdjustModal(item.id)}
                          className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Adjust
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'movements' && (
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-5 py-3.5">
            <div className="relative w-full min-w-0 sm:min-w-[220px] sm:flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={movSearch}
                onChange={(e) => {
                  setMovSearch(e.target.value);
                  setMovPage(1);
                }}
                placeholder="Search SKU, product, reason, ref..."
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <select
              value={movTypeFilter}
              onChange={(e) => {
                setMovTypeFilter(e.target.value);
                setMovPage(1);
              }}
              aria-label="Filter by movement type"
              className="w-full sm:w-auto rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-emerald-500 focus:outline-none"
            >
              <option value="all">All Movement Types</option>
              <option value="IN">Incoming (IN)</option>
              <option value="OUT">Outgoing (OUT)</option>
              <option value="ADJUSTMENT">Manual Adjustment</option>
            </select>
            <select
              value={movProductFilter}
              onChange={(e) => {
                setMovProductFilter(e.target.value);
                setMovPage(1);
              }}
              aria-label="Filter by product"
              className="w-full sm:w-auto rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-emerald-500 focus:outline-none"
            >
              <option value="all">All Products</option>
              {(overview?.items || []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          {loadingMovements ? (
            <TableSkeleton rows={8} cols={6} />
          ) : !movements || movements.items.length === 0 ? (
            <EmptyState
              icon={<Boxes className="h-6 w-6" />}
              title="No stock movements recorded"
              description="All purchases, sales, and manual stock adjustments appear in this audit ledger."
            />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="px-5 py-3">
                        <SortableHeader
                          label="Date & Time"
                          field="createdAt"
                          currentSortBy={movSortBy}
                          currentSortOrder={movSortOrder}
                          onSort={handleSortMovements}
                        />
                      </th>
                      <th className="px-4 py-3">
                        <SortableHeader
                          label="Product"
                          field="productName"
                          currentSortBy={movSortBy}
                          currentSortOrder={movSortOrder}
                          onSort={handleSortMovements}
                        />
                      </th>
                      <th className="px-4 py-3">
                        <SortableHeader
                          label="Movement"
                          field="movementType"
                          currentSortBy={movSortBy}
                          currentSortOrder={movSortOrder}
                          onSort={handleSortMovements}
                        />
                      </th>
                      <th className="px-4 py-3 text-right">
                        <SortableHeader
                          label="Qty"
                          field="quantity"
                          currentSortBy={movSortBy}
                          currentSortOrder={movSortOrder}
                          onSort={handleSortMovements}
                          align="right"
                        />
                      </th>
                      <th className="px-4 py-3 text-right">Prev → New</th>
                      <th className="px-4 py-3">Reference</th>
                      <th className="px-5 py-3">Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {movements.items.map((m) => (
                      <tr key={m.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3 text-xs text-slate-500 whitespace-nowrap">
                          {formatDateTime(m.createdAt, dateFormat)}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">{m.productName}</p>
                          <p className="font-mono text-xs text-slate-500">{m.sku}</p>
                        </td>
                        <td className="px-4 py-3">
                          <MovementTypeBadge type={m.movementType} />
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                          {m.quantity}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-600">
                          {m.previousQuantity} → <span className="font-semibold text-slate-900">{m.newQuantity}</span>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-600">
                          {m.referenceType}
                          {m.referenceCode ? ` · ${m.referenceCode}` : ''}
                        </td>
                        <td className="px-5 py-3 text-xs text-slate-600 max-w-xs">{m.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination
                page={movements.page}
                totalPages={movements.totalPages}
                total={movements.total}
                limit={movements.limit}
                onPageChange={setMovPage}
              />
            </>
          )}
        </div>
      )}

      {tab === 'alerts' && (
        <div className="rounded-xl border border-slate-200 bg-white">
          {alertItems.length === 0 ? (
            <EmptyState
              icon={<Boxes className="h-6 w-6" />}
              title="No low-stock or out-of-stock alerts"
              description="Every product in your catalog is currently stocked above its minimum threshold."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-5 py-3">Product</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3 text-right">Current Qty</th>
                    <th className="px-4 py-3 text-right">Min Stock Level</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Quick Restock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {alertItems.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3">
                        <p className="font-semibold text-slate-900">{item.name}</p>
                        <p className="font-mono text-xs text-slate-500">{item.sku}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{item.categoryName}</td>
                      <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-slate-900">
                        {item.quantity}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">
                        {item.minStockLevel}
                      </td>
                      <td className="px-4 py-3">
                        <StockStatusBadge
                          quantity={item.quantity}
                          minStockLevel={item.minStockLevel}
                        />
                      </td>
                      <td className="px-5 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openAdjustModal(item.id)}
                          className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Adjust Stock
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Manual Stock Adjustment Modal */}
      <Modal
        open={adjustOpen}
        onClose={() => setAdjustOpen(false)}
        title="Manual Stock Adjustment"
        subtitle="Record incoming stock, damaged/lost outgoing stock, or physical inventory count corrections."
        maxWidth="md"
      >
        <form onSubmit={handleAdjustSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Product *</label>
            <select
              required
              value={adjProductId}
              onChange={(e) => setAdjProductId(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            >
              {(overview?.items || []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.sku}) — Current: {p.quantity}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Movement Type *</label>
              <select
                value={adjType}
                onChange={(e) => {
                  const nextType = e.target.value as typeof adjType;
                  setAdjType(nextType);
                  if (nextType === 'ADJUSTMENT' && selectedProduct) {
                    setAdjQuantity(String(selectedProduct.quantity));
                  }
                }}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              >
                <option value="IN">Incoming (+ Add)</option>
                <option value="OUT">Outgoing (- Remove)</option>
                <option value="ADJUSTMENT">Set Physical Count</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {adjType === 'ADJUSTMENT' ? 'New Exact Count *' : 'Quantity *'}
              </label>
              <input
                type="number"
                min={adjType === 'ADJUSTMENT' ? '0' : '1'}
                step="1"
                required
                value={adjQuantity}
                onChange={(e) => setAdjQuantity(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          {selectedProduct && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
              Current Stock:{' '}
              <span className="font-mono font-semibold text-slate-900">
                {selectedProduct.quantity}
              </span>{' '}
              → Resulting Stock:{' '}
              <span className="font-mono font-bold text-emerald-700">
                {adjType === 'IN'
                  ? selectedProduct.quantity + (Number(adjQuantity) || 0)
                  : adjType === 'OUT'
                    ? selectedProduct.quantity - (Number(adjQuantity) || 0)
                    : Number(adjQuantity) || 0}
              </span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700">Reason *</label>
            <textarea
              rows={2}
              required
              minLength={3}
              value={adjReason}
              onChange={(e) => setAdjReason(e.target.value)}
              placeholder="e.g. Quarterly physical cycle count, damaged unit write-off, manual restock..."
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setAdjustOpen(false)}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {submitting ? 'Updating Stock...' : 'Apply Stock Adjustment'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
