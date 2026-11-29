import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Eye,
  FileDown,
  Package,
  Search,
  ShoppingBag,
  Truck,
} from 'lucide-react';
import { EmptyState } from '../components/ui/EmptyState.tsx';
import { TableSkeleton } from '../components/ui/LoadingSkeleton.tsx';
import { Modal } from '../components/ui/Modal.tsx';
import { Pagination } from '../components/ui/Pagination.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { apiRequest, buildQuery, notifyDataChanged } from '../services/apiClient.ts';
import type {
  OnlineOrderDetail,
  OnlineOrderStatus,
  OnlineOrderSummary,
  PaginatedResponse,
} from '../types/index.ts';
import { formatCurrency, formatDateTime } from '../utils/formatters.ts';
import { downloadOnlineOrderPdf } from '../utils/invoicePdf.ts';

const ORDER_STATUSES: OnlineOrderStatus[] = [
  'Pending',
  'Confirmed',
  'Processing',
  'Shipped',
  'Out for Delivery',
  'Delivered',
  'Cancelled',
  'Rejected',
  'Returned',
];

const ALLOWED_TRANSITIONS: Record<OnlineOrderStatus, OnlineOrderStatus[]> = {
  Pending: ['Pending', 'Confirmed', 'Processing', 'Shipped', 'Out for Delivery', 'Cancelled', 'Rejected'],
  Confirmed: ['Confirmed', 'Processing', 'Shipped', 'Out for Delivery', 'Cancelled', 'Rejected'],
  Processing: ['Processing', 'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled', 'Rejected'],
  Shipped: ['Shipped', 'Out for Delivery', 'Delivered', 'Returned'],
  'Out for Delivery': ['Out for Delivery', 'Delivered', 'Returned'],
  Delivered: ['Delivered', 'Returned'],
  Cancelled: ['Cancelled'],
  Rejected: ['Rejected'],
  Returned: ['Returned'],
};

function getOrderBadgeClass(status: string) {
  switch (status) {
    case 'Delivered':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'Confirmed':
    case 'Processing':
    case 'Shipped':
    case 'Out for Delivery':
      return 'bg-blue-50 text-blue-700 border-blue-200';
    case 'Pending':
      return 'bg-amber-50 text-amber-700 border-amber-200';
    default:
      return 'bg-red-50 text-red-700 border-red-200';
  }
}

export function OnlineOrdersPage() {
  const { adminProfile } = useAuth();
  const { showToast } = useToast();
  const currency = adminProfile?.currency || 'PKR';
  const dateFormat = adminProfile?.dateFormat || 'DD-MM-YYYY';

  const [orders, setOrders] = useState<PaginatedResponse<OnlineOrderSummary> | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [deliveryTypeFilter, setDeliveryTypeFilter] = useState('all');
  const [page, setPage] = useState(1);

  const [selectedOrder, setSelectedOrder] = useState<OnlineOrderDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [editStatus, setEditStatus] = useState<OnlineOrderStatus>('Pending');
  const [editPaymentStatus, setEditPaymentStatus] = useState<'unpaid' | 'paid' | 'refunded'>('unpaid');
  const [editProviderRef, setEditProviderRef] = useState('');
  const [editCourier, setEditCourier] = useState('');
  const [editTracking, setEditTracking] = useState('');
  const [editShippingStatus, setEditShippingStatus] = useState('');
  const [editInternalNotes, setEditInternalNotes] = useState('');
  const [editReturnApproved, setEditReturnApproved] = useState(false);
  const [editReturnReceived, setEditReturnReceived] = useState(false);
  const [editStatusNote, setEditStatusNote] = useState('');
  const [saving, setSaving] = useState(false);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const qs = buildQuery({
        search,
        status: statusFilter,
        paymentStatus: paymentFilter,
        deliveryType: deliveryTypeFilter,
        page,
        limit: 15,
      });
      const data = await apiRequest<PaginatedResponse<OnlineOrderSummary>>(`/api/admin/online-orders${qs}`);
      setOrders(data);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load online orders.', 'error');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, paymentFilter, deliveryTypeFilter, page, showToast]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadOrders();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [loadOrders]);

  const openOrderModal = async (orderId: string) => {
    setDetailLoading(true);
    setSelectedOrder(null);
    try {
      const detail = await apiRequest<OnlineOrderDetail>(`/api/admin/online-orders/${orderId}`);
      setSelectedOrder(detail);
      setEditStatus(detail.orderStatus);
      setEditPaymentStatus(detail.paymentStatus);
      setEditProviderRef(detail.paymentProviderReference || '');
      setEditCourier(detail.courierName || '');
      setEditTracking(detail.trackingNumber || '');
      setEditShippingStatus(detail.shippingStatus || '');
      setEditInternalNotes(detail.internalNotes || '');
      setEditReturnApproved(Boolean(detail.returnApproved));
      setEditReturnReceived(Boolean(detail.returnReceived));
      setEditStatusNote('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load order details.', 'error');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSaveOrderUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;
    setSaving(true);
    try {
      await apiRequest(`/api/admin/online-orders/${selectedOrder.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          orderStatus: editStatus,
          paymentStatus: editPaymentStatus,
          paymentProviderReference: editProviderRef.trim(),
          courierName: editCourier.trim(),
          trackingNumber: editTracking.trim(),
          shippingStatus: editShippingStatus.trim(),
          internalNotes: editInternalNotes.trim(),
          returnApproved: editStatus === 'Returned' ? editReturnApproved : undefined,
          returnReceived: editStatus === 'Returned' ? editReturnReceived : undefined,
          statusNote: editStatusNote.trim(),
        }),
      });
      showToast(`Order ${selectedOrder.orderNumber} updated to ${editStatus}.`, 'success');
      notifyDataChanged();
      await openOrderModal(selectedOrder.id);
      await loadOrders();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update online order.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const allowedStatuses = selectedOrder
    ? ALLOWED_TRANSITIONS[selectedOrder.orderStatus] || ORDER_STATUSES
    : ORDER_STATUSES;

  return (
    <div className="space-y-6">
      {/* Payment Ledger Separation Summary */}
      {orders?.paymentSummary && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
            <p className="text-xs font-semibold text-amber-800">Unpaid Active Orders (COD Pending)</p>
            <p className="mt-1 font-mono text-xl font-bold text-slate-900">
              {formatCurrency(orders.paymentSummary.unpaidAmount, currency)}
            </p>
            <p className="mt-0.5 text-[11px] text-amber-700">
              {orders.paymentSummary.unpaidCount} active order(s) awaiting collection
            </p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
            <p className="text-xs font-semibold text-emerald-800">Paid &amp; Settled Orders</p>
            <p className="mt-1 font-mono text-xl font-bold text-slate-900">
              {formatCurrency(orders.paymentSummary.paidAmount, currency)}
            </p>
            <p className="mt-0.5 text-[11px] text-emerald-700">
              {orders.paymentSummary.paidCount} order(s) settled
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-semibold text-slate-600">Refunded Orders</p>
            <p className="mt-1 font-mono text-xl font-bold text-slate-900">
              {orders.paymentSummary.refundedCount}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">Tracked separately from COD cashflow</p>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[240px] flex-1 max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search order #, customer, phone, or city..."
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by order status"
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-emerald-500 focus:outline-none"
        >
          <option value="all">All Order Statuses</option>
          {ORDER_STATUSES.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>

        <select
          value={paymentFilter}
          onChange={(e) => {
            setPaymentFilter(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by payment status"
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-emerald-500 focus:outline-none"
        >
          <option value="all">All Payments</option>
          <option value="unpaid">Unpaid (COD / Pending)</option>
          <option value="paid">Paid / Settled</option>
          <option value="refunded">Refunded</option>
        </select>

        <select
          value={deliveryTypeFilter}
          onChange={(e) => {
            setDeliveryTypeFilter(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by delivery type"
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-emerald-500 focus:outline-none"
        >
          <option value="all">Local &amp; Nationwide</option>
          <option value="local">Local Sahiwal Delivery</option>
          <option value="nationwide">Nationwide Courier</option>
        </select>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-slate-200 bg-white">
        {loading ? (
          <TableSkeleton rows={8} cols={7} />
        ) : !orders || orders.items.length === 0 ? (
          <EmptyState
            icon={<ShoppingBag className="h-6 w-6" />}
            title="No online orders found"
            description="Customer orders placed through the StockPilot storefront will appear here for fulfillment and COD tracking."
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-5 py-3">Order #</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">City / Delivery</th>
                    <th className="px-4 py-3 text-right">Payable</th>
                    <th className="px-4 py-3">Payment</th>
                    <th className="px-4 py-3">Order Status</th>
                    <th className="px-4 py-3">Placed On</th>
                    <th className="px-5 py-3 text-right">Manage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {orders.items.map((ord) => (
                    <tr key={ord.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3">
                        <p className="font-mono text-xs font-bold text-slate-900">{ord.orderNumber}</p>
                        <p className="text-[11px] text-slate-500">{ord.totalUnits || 0} unit(s)</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{ord.customerName}</p>
                        <p className="text-xs text-slate-500">{ord.customerPhone}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-800">{ord.city}</p>
                        <p className="text-xs text-slate-500 capitalize">
                          {ord.deliveryType} · {ord.courierName}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-slate-900">
                        {formatCurrency(ord.totalAmount, currency)}
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-xs font-semibold text-slate-800">{ord.paymentMethod}</p>
                        <span
                          className={`text-[11px] font-semibold uppercase ${
                            ord.paymentStatus === 'paid'
                              ? 'text-emerald-700'
                              : ord.paymentStatus === 'refunded'
                                ? 'text-slate-500'
                                : 'text-amber-700'
                          }`}
                        >
                          {ord.paymentStatus}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-semibold ${getOrderBadgeClass(
                            ord.orderStatus
                          )}`}
                        >
                          {ord.orderStatus}
                        </span>
                        {ord.cancellationRequested && (
                          <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-red-600">
                            <AlertTriangle className="h-3 w-3" />
                            Cancel Requested
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">
                        {formatDateTime(ord.createdAt, dateFormat)}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openOrderModal(ord.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Eye className="h-3.5 w-3.5 text-emerald-600" />
                          Manage
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={orders.page}
              totalPages={orders.totalPages}
              total={orders.total}
              limit={orders.limit}
              onPageChange={setPage}
            />
          </>
        )}
      </div>

      {/* Order Fulfillment Modal */}
      <Modal
        open={detailLoading || Boolean(selectedOrder)}
        onClose={() => {
          setSelectedOrder(null);
          setDetailLoading(false);
        }}
        title={selectedOrder ? `Order ${selectedOrder.orderNumber}` : 'Loading Order...'}
        subtitle={
          selectedOrder
            ? `${selectedOrder.customerName} · ${selectedOrder.city} · Placed ${formatDateTime(
                selectedOrder.createdAt,
                dateFormat
              )}`
            : undefined
        }
        maxWidth="3xl"
      >
        {detailLoading || !selectedOrder ? (
          <TableSkeleton rows={5} cols={4} />
        ) : (
          <div className="space-y-6">
            {selectedOrder.cancellationRequested && (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
                <p className="font-bold">Customer Requested Cancellation</p>
                <p className="mt-0.5">Reason: {selectedOrder.cancellationReason || 'No reason specified.'}</p>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs space-y-1.5">
                <p className="font-bold text-slate-900">Customer &amp; Delivery Address</p>
                <p className="font-semibold text-slate-800">{selectedOrder.customerName}</p>
                <p className="text-slate-600">
                  {selectedOrder.customerPhone} · {selectedOrder.customerEmail}
                </p>
                <p className="text-slate-700">
                  {selectedOrder.deliveryAddress}, {selectedOrder.city}
                  {selectedOrder.postalCode ? ` (${selectedOrder.postalCode})` : ''}
                </p>
                {selectedOrder.deliveryInstructions && (
                  <p className="text-slate-500">Note: {selectedOrder.deliveryInstructions}</p>
                )}
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs space-y-1.5">
                <p className="font-bold text-slate-900">Financial &amp; Stock Ledger Summary</p>
                <div className="flex justify-between">
                  <span className="text-slate-600">Items Subtotal</span>
                  <span className="font-mono font-semibold">{formatCurrency(selectedOrder.subtotal, currency)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Delivery Fee ({selectedOrder.deliveryType})</span>
                  <span className="font-mono font-semibold">
                    {formatCurrency(selectedOrder.deliveryCharge, currency)}
                  </span>
                </div>
                {Number(selectedOrder.discountAmount) > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Discount {selectedOrder.couponCode ? `(${selectedOrder.couponCode})` : ''}</span>
                    <span className="font-mono font-semibold">
                      -{formatCurrency(selectedOrder.discountAmount, currency)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between border-t border-slate-200 pt-1.5 text-sm font-bold text-slate-900">
                  <span>Payable Total</span>
                  <span className="font-mono text-emerald-700">
                    {formatCurrency(selectedOrder.totalAmount, currency)}
                  </span>
                </div>
                <p className="pt-1 text-[11px] text-slate-500">
                  Inventory Status:{' '}
                  <span className="font-semibold text-slate-700">
                    {selectedOrder.stockReserved
                      ? 'Stock Reserved / Deducted'
                      : 'Stock Released Back to Inventory'}
                  </span>
                </p>
              </div>
            </div>

            {/* Order Items */}
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="px-3.5 py-2.5">Product</th>
                    <th className="px-3.5 py-2.5 text-right">Qty</th>
                    <th className="px-3.5 py-2.5 text-right">Unit Price</th>
                    <th className="px-3.5 py-2.5 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selectedOrder.items.map((item) => (
                    <tr key={item.id}>
                      <td className="px-3.5 py-2.5">
                        <div className="flex items-center gap-2.5">
                          {item.imageUrl ? (
                            <img
                              src={item.imageUrl}
                              alt={item.productName}
                              className="h-9 w-9 rounded object-cover border border-slate-200"
                            />
                          ) : (
                            <div className="flex h-9 w-9 items-center justify-center rounded bg-slate-100 text-slate-400">
                              <Package className="h-4 w-4" />
                            </div>
                          )}
                          <div>
                            <p className="font-semibold text-slate-900">{item.productName}</p>
                            <p className="font-mono text-[11px] text-slate-500">{item.sku}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono font-semibold">{item.quantity}</td>
                      <td className="px-3.5 py-2.5 text-right font-mono">
                        {formatCurrency(item.unitPrice, currency)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono font-semibold text-slate-900">
                        {formatCurrency(item.lineTotal, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Fulfillment & Payment Form */}
            <form onSubmit={handleSaveOrderUpdate} className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-4">
              <div className="flex items-center gap-2">
                <Truck className="h-4 w-4 text-emerald-600" />
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                  Update Status, Courier &amp; COD Payment
                </h4>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Order Status</label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as OnlineOrderStatus)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                  >
                    {allowedStatuses.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">Payment Status</label>
                  <select
                    value={editPaymentStatus}
                    onChange={(e) => setEditPaymentStatus(e.target.value as 'unpaid' | 'paid' | 'refunded')}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                  >
                    <option value="unpaid">Unpaid (COD Pending)</option>
                    <option value="paid">Paid / Cash Collected</option>
                    <option value="refunded">Refunded</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">Shipping Status</label>
                  <input
                    type="text"
                    value={editShippingStatus}
                    onChange={(e) => setEditShippingStatus(e.target.value)}
                    placeholder="e.g. Dispatched from Sahiwal"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              {editStatus === 'Returned' && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 space-y-2 text-xs text-amber-900">
                  <p className="font-bold">Return Authorization &amp; Physical Inspection Guard</p>
                  <p className="text-amber-800">
                    Inventory is ONLY restocked once authorized return approval AND physical parcel receipt are confirmed.
                  </p>
                  <div className="flex flex-wrap gap-4 pt-1">
                    <label className="flex items-center gap-2 font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editReturnApproved}
                        onChange={(e) => {
                          setEditReturnApproved(e.target.checked);
                          if (!e.target.checked) setEditReturnReceived(false);
                        }}
                        className="h-4 w-4 rounded border-amber-400 text-emerald-600"
                      />
                      Return Authorized / Approved
                    </label>
                    <label className="flex items-center gap-2 font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!editReturnApproved}
                        checked={editReturnReceived}
                        onChange={(e) => setEditReturnReceived(e.target.checked)}
                        className="h-4 w-4 rounded border-amber-400 text-emerald-600 disabled:opacity-40"
                      />
                      Physical Parcel Received &amp; Inspected (Restocks Inventory Once)
                    </label>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Courier Partner</label>
                  <input
                    type="text"
                    value={editCourier}
                    onChange={(e) => setEditCourier(e.target.value)}
                    placeholder="StockPilot Local Rider / TCS / Leopards"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">Tracking Number</label>
                  <input
                    type="text"
                    value={editTracking}
                    onChange={(e) => setEditTracking(e.target.value)}
                    placeholder="Airway bill / rider ID"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">Payment Reference</label>
                  <input
                    type="text"
                    value={editProviderRef}
                    onChange={(e) => setEditProviderRef(e.target.value)}
                    placeholder="Receipt / Txn Ref"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Internal Admin Notes</label>
                  <input
                    type="text"
                    value={editInternalNotes}
                    onChange={(e) => setEditInternalNotes(e.target.value)}
                    placeholder="Private staff dispatch notes (hidden from customer)..."
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Audit History Note</label>
                  <input
                    type="text"
                    value={editStatusNote}
                    onChange={(e) => setEditStatusNote(e.target.value)}
                    placeholder="Optional note logged to order timeline..."
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => downloadOnlineOrderPdf(selectedOrder, currency)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <FileDown className="h-4 w-4 text-emerald-600" />
                  Download Receipt PDF
                </button>

                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {saving ? 'Updating...' : 'Save Order Update'}
                </button>
              </div>
            </form>

            {selectedOrder.history && selectedOrder.history.length > 0 && (
              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-600">
                  Order Audit History ({selectedOrder.history.length})
                </h4>
                <div className="max-h-48 overflow-y-auto space-y-2">
                  {selectedOrder.history.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex items-start justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-slate-800">
                          {entry.previousStatus ? `${entry.previousStatus} → ${entry.newStatus}` : entry.newStatus}{' '}
                          <span className="ml-1 text-[10px] font-medium uppercase text-slate-500">
                            ({entry.changedByType})
                          </span>
                        </p>
                        <p className="text-slate-600">{entry.note}</p>
                      </div>
                      <span className="shrink-0 text-[11px] text-slate-400">
                        {formatDateTime(entry.createdAt, dateFormat)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
