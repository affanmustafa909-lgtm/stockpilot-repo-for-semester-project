import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  FolderTree,
  Package,
  Plus,
  RefreshCw,
  ShoppingCart,
  TrendingUp,
  Truck,
  XCircle,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DashboardSkeleton } from '../components/ui/LoadingSkeleton.tsx';
import { PaymentStatusBadge, StockStatusBadge } from '../components/ui/StatusBadge.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { apiRequest } from '../services/apiClient.ts';
import type { DashboardData, NavPage } from '../types/index.ts';
import {
  formatCompactCurrency,
  formatCurrency,
  formatDate,
  formatNumber,
} from '../utils/formatters.ts';

interface DashboardPageProps {
  onNavigate: (page: NavPage) => void;
}

export function DashboardPage({ onNavigate }: DashboardPageProps) {
  const { adminProfile } = useAuth();
  const currency = adminProfile?.currency || 'PKR';
  const dateFormat = adminProfile?.dateFormat || 'DD-MM-YYYY';
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<DashboardData>('/api/dashboard');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  if (loading) {
    return <DashboardSkeleton />;
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-red-200 bg-white p-8 text-center">
        <p className="text-base font-semibold text-slate-900">Unable to load dashboard</p>
        <p className="mt-1 text-sm text-slate-500">{error || 'No data returned.'}</p>
        <button
          type="button"
          onClick={loadDashboard}
          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
        >
          <RefreshCw className="h-4 w-4" />
          Retry
        </button>
      </div>
    );
  }

  const { kpis } = data;

  const statCards = [
    {
      label: 'Total Products',
      value: formatNumber(kpis.totalProducts),
      sub: 'Active catalog SKUs',
      icon: Package,
      action: () => onNavigate('products'),
    },
    {
      label: 'Total Categories',
      value: formatNumber(kpis.totalCategories),
      sub: 'Organized product groups',
      icon: FolderTree,
      action: () => onNavigate('categories'),
    },
    {
      label: 'Total Suppliers',
      value: formatNumber(kpis.totalSuppliers),
      sub: 'Verified vendors',
      icon: Truck,
      action: () => onNavigate('suppliers'),
    },
    {
      label: "Today's Sales",
      value: formatCurrency(kpis.todaySales, currency),
      sub: `${kpis.todaySalesCount} order(s) today`,
      icon: Banknote,
      action: () => onNavigate('sales'),
    },
    {
      label: 'Monthly Revenue',
      value: formatCurrency(kpis.monthlyRevenue, currency),
      sub: `${kpis.monthlySalesCount} invoice(s) this month`,
      icon: TrendingUp,
      highlight: 'emerald',
      action: () => onNavigate('reports'),
    },
    {
      label: 'Total Purchases',
      value: formatCurrency(kpis.totalPurchases, currency),
      sub: `${kpis.totalPurchasesCount} purchase order(s)`,
      icon: ShoppingCart,
      action: () => onNavigate('purchases'),
    },
    {
      label: 'Low Stock Products',
      value: formatNumber(kpis.lowStockProducts),
      sub: 'At or below minimum level',
      icon: AlertTriangle,
      highlight: kpis.lowStockProducts > 0 ? 'amber' : undefined,
      action: () => onNavigate('inventory'),
    },
    {
      label: 'Out of Stock Products',
      value: formatNumber(kpis.outOfStockProducts),
      sub: 'Requires immediate restock',
      icon: XCircle,
      highlight: kpis.outOfStockProducts > 0 ? 'red' : undefined,
      action: () => onNavigate('inventory'),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm text-slate-500">
            Real-time operational overview for{' '}
            <span className="font-semibold text-slate-700">
              {adminProfile?.businessName || 'StockPilot General Store'}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('purchases')}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
          >
            <Plus className="h-4 w-4 text-slate-500" />
            Record Purchase
          </button>
          <button
            type="button"
            onClick={() => onNavigate('sales')}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            New Sale
          </button>
        </div>
      </div>

      {/* 8 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {statCards.map((card) => {
          const Icon = card.icon;
          const iconBg =
            card.highlight === 'emerald'
              ? 'bg-emerald-50 text-emerald-700'
              : card.highlight === 'amber'
                ? 'bg-amber-50 text-amber-700'
                : card.highlight === 'red'
                  ? 'bg-red-50 text-red-700'
                  : 'bg-slate-100 text-slate-700';

          return (
            <button
              key={card.label}
              type="button"
              onClick={card.action}
              className="group rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-slate-300"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-500">{card.label}</span>
                <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${iconBg}`}>
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-3 font-mono text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
                {card.value}
              </p>
              <p className="mt-1 flex items-center justify-between text-xs text-slate-500">
                <span>{card.sub}</span>
                <ArrowRight className="h-3.5 w-3.5 opacity-0 transition-opacity group-hover:opacity-100 text-slate-400" />
              </p>
            </button>
          );
        })}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Monthly Sales vs Purchases Trend */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Revenue & Procurement Trend
              </h2>
              <p className="text-xs text-slate-500">6-month sales revenue vs. purchase spend</p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600" />
                Sales Revenue
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-slate-800" />
                Purchases
              </span>
            </div>
          </div>

          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.monthlySeries} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#059669" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#059669" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 12, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatCompactCurrency(v, currency)}
                />
                <Tooltip
                  formatter={(value) => formatCurrency(Number(value ?? 0), currency)}
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #e2e8f0',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="sales"
                  name="Sales Revenue"
                  stroke="#059669"
                  strokeWidth={2.2}
                  fillOpacity={1}
                  fill="url(#salesFill)"
                />
                <Area
                  type="monotone"
                  dataKey="purchases"
                  name="Purchases"
                  stroke="#0f172a"
                  strokeWidth={2}
                  fillOpacity={0}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Inventory Value by Category */}
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="border-b border-slate-100 pb-4">
            <h2 className="text-base font-semibold text-slate-900">Inventory Overview</h2>
            <p className="text-xs text-slate-500">Retail stock value by category</p>
          </div>
          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.categoryInventory}
                layout="vertical"
                margin={{ top: 6, right: 16, left: 6, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatCompactCurrency(v, currency)}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={100}
                  tick={{ fontSize: 11, fill: '#334155' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(value) => formatCurrency(Number(value ?? 0), currency)}
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #e2e8f0',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="stockValue" name="Stock Value" fill="#0f172a" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Top-Selling Products & Low-Stock Alerts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Top-Selling Products */}
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Top-Selling Products</h2>
              <p className="text-xs text-slate-500">Ranked by total units sold</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-800"
            >
              View Reports
            </button>
          </div>
          <div className="overflow-x-auto">
            {data.topSellingProducts.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-slate-500">
                No sales recorded yet.
              </p>
            ) : (
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50 text-xs font-semibold text-slate-500">
                    <th className="px-5 py-2.5">Product</th>
                    <th className="px-4 py-2.5 text-right">Sold</th>
                    <th className="px-4 py-2.5 text-right">Stock</th>
                    <th className="px-5 py-2.5 text-right">Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.topSellingProducts.map((item) => (
                    <tr key={item.productId} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3">
                        <p className="font-medium text-slate-900">{item.name}</p>
                        <p className="text-xs text-slate-500">
                          {item.sku} · {item.categoryName}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                        {item.unitsSold}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                        {item.currentStock}
                      </td>
                      <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {formatCurrency(item.revenue, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Low-Stock Alerts */}
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Low-Stock Alerts</h2>
              <p className="text-xs text-slate-500">Products requiring restock attention</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-800"
            >
              Manage Stock
            </button>
          </div>
          <div className="overflow-x-auto">
            {data.lowStockAlerts.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-slate-500">
                All products are well-stocked above minimum thresholds.
              </p>
            ) : (
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50 text-xs font-semibold text-slate-500">
                    <th className="px-5 py-2.5">Product</th>
                    <th className="px-4 py-2.5 text-right">Qty / Min</th>
                    <th className="px-5 py-2.5 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.lowStockAlerts.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3">
                        <p className="font-medium text-slate-900">{item.name}</p>
                        <p className="text-xs text-slate-500">
                          {item.sku} · {item.categoryName}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                        <span className="font-semibold text-slate-900">{item.quantity}</span> /{' '}
                        {item.minStockLevel}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <StockStatusBadge
                          quantity={item.quantity}
                          minStockLevel={item.minStockLevel}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>

      {/* Recent Sales & Recent Purchases */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Recent Sales */}
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Recent Sales</h2>
              <p className="text-xs text-slate-500">Latest customer invoices</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('sales')}
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-800"
            >
              All Sales
            </button>
          </div>
          <div className="overflow-x-auto">
            {data.recentSales.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-slate-500">No sales recorded yet.</p>
            ) : (
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50 text-xs font-semibold text-slate-500">
                    <th className="px-5 py-2.5">Invoice</th>
                    <th className="px-4 py-2.5">Customer</th>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-5 py-2.5 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.recentSales.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-mono text-xs font-semibold text-slate-900">
                        {s.invoiceNumber}
                      </td>
                      <td className="px-4 py-3 text-slate-700">{s.customerName}</td>
                      <td className="px-4 py-3 text-xs text-slate-500">
                        {formatDate(s.saleDate, dateFormat)}
                      </td>
                      <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums text-emerald-700">
                        {formatCurrency(s.totalAmount, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Recent Purchases */}
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Recent Purchases</h2>
              <p className="text-xs text-slate-500">Latest supplier restock orders</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('purchases')}
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-800"
            >
              All Purchases
            </button>
          </div>
          <div className="overflow-x-auto">
            {data.recentPurchases.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-slate-500">
                No purchases recorded yet.
              </p>
            ) : (
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50 text-xs font-semibold text-slate-500">
                    <th className="px-5 py-2.5">PO #</th>
                    <th className="px-4 py-2.5">Supplier</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-5 py-2.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.recentPurchases.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-mono text-xs font-semibold text-slate-900">
                        {p.purchaseNumber}
                      </td>
                      <td className="px-4 py-3 text-slate-700">{p.supplierName}</td>
                      <td className="px-4 py-3">
                        <PaymentStatusBadge status={p.paymentStatus} />
                      </td>
                      <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {formatCurrency(p.totalAmount, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
