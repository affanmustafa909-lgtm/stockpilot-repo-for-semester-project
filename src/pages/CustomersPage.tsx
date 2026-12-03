import { useCallback, useEffect, useState } from 'react';
import { Eye, MapPin, Search, ShieldCheck, ShieldOff, Users } from 'lucide-react';
import { EmptyState } from '../components/ui/EmptyState.tsx';
import { TableSkeleton } from '../components/ui/LoadingSkeleton.tsx';
import { Modal } from '../components/ui/Modal.tsx';
import { Pagination } from '../components/ui/Pagination.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { apiRequest, buildQuery } from '../services/apiClient.ts';
import type { CustomerAddress, OnlineOrderSummary, PaginatedResponse } from '../types/index.ts';
import { formatCurrency, formatDateTime } from '../utils/formatters.ts';

interface AdminCustomerRow {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  defaultCity: string;
  isActive: boolean;
  createdAt: string;
  orderCount: number;
  totalSpend: string;
  lastOrderAt: string | null;
}

interface AdminCustomerDetail {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  defaultCity: string;
  isActive: boolean;
  createdAt: string;
  addresses: CustomerAddress[];
  orders: OnlineOrderSummary[];
}

export function CustomersPage() {
  const { adminProfile } = useAuth();
  const { showToast } = useToast();
  const currency = adminProfile?.currency || 'PKR';
  const dateFormat = adminProfile?.dateFormat || 'DD-MM-YYYY';

  const [customers, setCustomers] = useState<PaginatedResponse<AdminCustomerRow> | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [detail, setDetail] = useState<AdminCustomerDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    try {
      const qs = buildQuery({ search, page, limit: 15 });
      const data = await apiRequest<PaginatedResponse<AdminCustomerRow>>(`/api/admin/customers${qs}`);
      setCustomers(data);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load customers.', 'error');
    } finally {
      setLoading(false);
    }
  }, [search, page, showToast]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadCustomers();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [loadCustomers]);

  const openDetail = async (id: string) => {
    setDetailLoading(true);
    setDetail(null);
    try {
      const res = await apiRequest<AdminCustomerDetail>(`/api/admin/customers/${id}`);
      setDetail(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load customer profile.', 'error');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleToggleActive = async (row: AdminCustomerRow) => {
    try {
      const updated = await apiRequest<{ isActive: boolean }>(`/api/admin/customers/${row.id}/toggle`, {
        method: 'PATCH',
      });
      showToast(
        `${row.fullName} is now ${updated.isActive ? 'active' : 'suspended'}.`,
        'success'
      );
      await loadCustomers();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update customer status.', 'error');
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
            placeholder="Search customer name, email, phone, or city..."
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
          />
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white">
        {loading ? (
          <TableSkeleton rows={7} cols={6} />
        ) : !customers || customers.items.length === 0 ? (
          <EmptyState
            icon={<Users className="h-6 w-6" />}
            title="No registered storefront customers yet"
            description="Customers who sign up on your online store will appear here with order totals and delivery addresses."
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-5 py-3">Customer</th>
                    <th className="px-4 py-3">Phone &amp; City</th>
                    <th className="px-4 py-3 text-right">Orders</th>
                    <th className="px-4 py-3 text-right">Total Spend</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {customers.items.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3">
                        <p className="font-semibold text-slate-900">{row.fullName}</p>
                        <p className="text-xs text-slate-500">{row.email}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-slate-800">{row.phone || '—'}</p>
                        <p className="text-xs text-slate-500">{row.defaultCity}</p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold">{row.orderCount}</td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900">
                        {formatCurrency(row.totalSpend, currency)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block rounded border px-2 py-0.5 text-xs font-semibold ${
                            row.isActive
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              : 'border-red-200 bg-red-50 text-red-700'
                          }`}
                        >
                          {row.isActive ? 'Active' : 'Suspended'}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openDetail(row.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Details
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleActive(row)}
                            title={row.isActive ? 'Suspend account' : 'Activate account'}
                            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
                          >
                            {row.isActive ? (
                              <ShieldOff className="h-3.5 w-3.5 text-amber-600" />
                            ) : (
                              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={customers.page}
              totalPages={customers.totalPages}
              total={customers.total}
              limit={customers.limit}
              onPageChange={setPage}
            />
          </>
        )}
      </div>

      <Modal
        open={detailLoading || Boolean(detail)}
        onClose={() => {
          setDetail(null);
          setDetailLoading(false);
        }}
        title={detail ? detail.fullName : 'Loading Customer...'}
        subtitle={detail ? `${detail.email} · ${detail.phone || 'No phone'} · ${detail.defaultCity}` : undefined}
        maxWidth="2xl"
      >
        {detailLoading || !detail ? (
          <TableSkeleton rows={4} cols={3} />
        ) : (
          <div className="space-y-5">
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Saved Delivery Addresses ({detail.addresses.length})
              </h4>
              {detail.addresses.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">No saved addresses recorded.</p>
              ) : (
                <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {detail.addresses.map((addr) => (
                    <div key={addr.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                      <p className="font-bold text-slate-900 flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-emerald-600" />
                        {addr.label} {addr.isDefault ? '(Default)' : ''}
                      </p>
                      <p className="mt-1 text-slate-700">
                        {addr.recipientName} · {addr.phone}
                      </p>
                      <p className="text-slate-600">
                        {addr.addressLine}, {addr.city}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Online Order History ({detail.orders.length})
              </h4>
              {detail.orders.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">Customer has not placed any online orders yet.</p>
              ) : (
                <div className="mt-2 overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                        <th className="px-3 py-2">Order #</th>
                        <th className="px-3 py-2">City</th>
                        <th className="px-3 py-2 text-right">Total</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {detail.orders.map((ord) => (
                        <tr key={ord.id}>
                          <td className="px-3 py-2 font-mono font-semibold text-slate-900">
                            {ord.orderNumber}
                          </td>
                          <td className="px-3 py-2 text-slate-600">{ord.city}</td>
                          <td className="px-3 py-2 text-right font-mono font-semibold">
                            {formatCurrency(ord.totalAmount, currency)}
                          </td>
                          <td className="px-3 py-2 font-semibold text-slate-800">{ord.orderStatus}</td>
                          <td className="px-3 py-2 text-slate-500">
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
        )}
      </Modal>
    </div>
  );
}
