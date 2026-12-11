import { useCallback, useEffect, useState } from 'react';
import { Download, FileSpreadsheet, Printer, RefreshCw } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DashboardSkeleton } from '../components/ui/LoadingSkeleton.tsx';
import { StockStatusBadge } from '../components/ui/StatusBadge.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { apiRequest, buildQuery } from '../services/apiClient.ts';
import type { ReportsData } from '../types/index.ts';
import {
  formatCompactCurrency,
  formatCurrency,
  formatDate,
  formatNumber,
} from '../utils/formatters.ts';
import {
  downloadReportCsv,
  downloadReportPdf,
  printReportDocument,
} from '../utils/reportExport.ts';

const CHART_COLORS = ['#059669', '#0f172a', '#2563eb', '#d97706', '#64748b'];

export function ReportsPage() {
  const { adminProfile } = useAuth();
  const { showToast } = useToast();
  const currency = adminProfile?.currency || 'PKR';
  const dateFormat = adminProfile?.dateFormat || 'DD-MM-YYYY';

  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly' | 'yearly'>('monthly');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [data, setData] = useState<ReportsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [exportingType, setExportingType] = useState<'print' | 'pdf' | 'csv' | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const qs = buildQuery({
        period,
        from: fromDate,
        to: toDate,
      });
      const res = await apiRequest<ReportsData>(`/api/reports${qs}`);
      setData(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load reports.', 'error');
    } finally {
      setLoading(false);
    }
  }, [period, fromDate, toDate, showToast]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const handlePrintReport = async () => {
    if (!data) {
      showToast('Report data is still loading.', 'error');
      return;
    }
    setExportingType('print');
    try {
      const mode = await printReportDocument(data, { currency, dateFormat, adminProfile });
      if (mode === 'pdf_fallback') {
        showToast(
          'Print dialog is blocked in embedded preview — downloaded print-ready PDF instead.',
          'info'
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not print report.', 'error');
    } finally {
      setExportingType(null);
    }
  };

  const handleDownloadPdf = async () => {
    if (!data) {
      showToast('Report data is still loading.', 'error');
      return;
    }
    setExportingType('pdf');
    try {
      const filename = await downloadReportPdf(data, { currency, dateFormat, adminProfile });
      showToast(`Downloaded ${filename}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to download PDF report.', 'error');
    } finally {
      setExportingType(null);
    }
  };

  const handleDownloadCsv = () => {
    if (!data) {
      showToast('Report data is still loading.', 'error');
      return;
    }
    setExportingType('csv');
    try {
      const filename = downloadReportCsv(data, { currency, dateFormat, adminProfile });
      showToast(`Downloaded ${filename}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to download CSV report.', 'error');
    } finally {
      setExportingType(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Controls & Period Tabs */}
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex max-w-full flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
            {(['daily', 'weekly', 'monthly', 'yearly'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold capitalize transition-colors ${
                  period === p
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {p}
              </button>
            ))}
          </div>

          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            aria-label="Report start date"
            className="w-full sm:w-auto rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 focus:border-emerald-500 focus:outline-none"
          />
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            aria-label="Report end date"
            className="w-full sm:w-auto rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 focus:border-emerald-500 focus:outline-none"
          />
          {(fromDate || toDate) && (
            <button
              type="button"
              onClick={() => {
                setFromDate('');
                setToDate('');
              }}
              className="text-xs font-semibold text-slate-500 underline hover:text-slate-800"
            >
              Reset dates
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadReports}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleDownloadCsv}
            disabled={loading || !data || exportingType !== null}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
            {exportingType === 'csv' ? 'Exporting...' : 'Download CSV'}
          </button>
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={loading || !data || exportingType !== null}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            {exportingType === 'pdf' ? 'Generating PDF...' : 'Download PDF'}
          </button>
          <button
            type="button"
            onClick={handlePrintReport}
            disabled={loading || !data || exportingType !== null}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <Printer className="h-3.5 w-3.5" />
            {exportingType === 'print' ? 'Preparing...' : 'Print Report'}
          </button>
        </div>
      </div>

      {loading || !data ? (
        <DashboardSkeleton />
      ) : (
        <div className="print-container space-y-6">
          {/* Print Heading */}
          <div className="hidden print-only border-b border-slate-200 pb-4">
            <h2 className="text-xl font-bold text-slate-900">
              StockPilot Business & Analytics Report ({data.period.toUpperCase()})
            </h2>
            <p className="text-xs text-slate-500">
              Period: {formatDate(data.from, dateFormat)} – {formatDate(data.to, dateFormat)}
            </p>
          </div>

          {/* Revenue & Purchase Summary Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-semibold text-slate-500">Total Revenue</p>
              <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-emerald-700">
                {formatCurrency(data.summary.totalRevenue, currency)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {data.summary.salesCount} sale(s) · Avg{' '}
                {formatCurrency(data.summary.averageOrderValue, currency)}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-semibold text-slate-500">Purchase Spend</p>
              <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
                {formatCurrency(data.summary.totalPurchaseSpend, currency)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {data.summary.purchaseCount} purchase order(s)
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-semibold text-slate-500">Net Cashflow</p>
              <p
                className={`mt-2 font-mono text-2xl font-bold tabular-nums ${
                  data.summary.netCashflow >= 0 ? 'text-emerald-700' : 'text-red-600'
                }`}
              >
                {formatCurrency(data.summary.netCashflow, currency)}
              </p>
              <p className="mt-1 text-xs text-slate-500">Revenue minus purchase spend</p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-semibold text-slate-500">Total Discounts Given</p>
              <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
                {formatCurrency(data.summary.totalDiscounts, currency)}
              </p>
              <p className="mt-1 text-xs text-slate-500">Across selected date window</p>
            </div>
          </div>

          {/* Charts: Sales Trend + Category Distribution */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
              <div className="border-b border-slate-100 pb-3">
                <h2 className="text-base font-semibold text-slate-900 capitalize">
                  {data.period} Sales & Purchases Trend
                </h2>
                <p className="text-xs text-slate-500">
                  {formatDate(data.from, dateFormat)} to {formatDate(data.to, dateFormat)}
                </p>
              </div>
              <div className="mt-4 h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.trendSeries} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => formatCompactCurrency(v, currency)}
                    />
                    <Tooltip
                      formatter={(val) => formatCurrency(Number(val ?? 0), currency)}
                      contentStyle={{ borderRadius: '8px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Line
                      type="monotone"
                      dataKey="revenue"
                      name="Sales Revenue"
                      stroke="#059669"
                      strokeWidth={2.5}
                      dot={{ r: 3 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="purchases"
                      name="Purchase Cost"
                      stroke="#0f172a"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="border-b border-slate-100 pb-3">
                <h2 className="text-base font-semibold text-slate-900">Category Distribution</h2>
                <p className="text-xs text-slate-500">Units on hand by category</p>
              </div>
              <div className="mt-4 h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.categoryBreakdown}
                      dataKey="stockUnits"
                      nameKey="categoryName"
                      innerRadius={52}
                      outerRadius={84}
                      paddingAngle={2}
                    >
                      {data.categoryBreakdown.map((_, idx) => (
                        <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val) => `${formatNumber(Number(val ?? 0))} units`}
                      contentStyle={{ borderRadius: '8px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Best-Selling Products Bar Chart + Table */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="border-b border-slate-100 pb-3">
                <h2 className="text-base font-semibold text-slate-900">
                  Top-Selling Products (Revenue)
                </h2>
              </div>
              <div className="mt-4 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={data.bestSelling.slice(0, 6)}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 6, bottom: 0 }}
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
                      width={130}
                      tick={{ fontSize: 11, fill: '#334155' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      formatter={(val) => formatCurrency(Number(val ?? 0), currency)}
                      contentStyle={{ borderRadius: '8px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                    />
                    <Bar dataKey="revenue" name="Revenue" fill="#059669" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-100 px-5 py-4">
                <h2 className="text-base font-semibold text-slate-900">Inventory Valuation Report</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                      <th className="px-4 py-2.5">Category</th>
                      <th className="px-3 py-2.5 text-right">SKUs</th>
                      <th className="px-3 py-2.5 text-right">Units</th>
                      <th className="px-3 py-2.5 text-right">Cost Value</th>
                      <th className="px-4 py-2.5 text-right">Retail Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.categoryBreakdown.map((c) => (
                      <tr key={c.categoryId}>
                        <td className="px-4 py-2.5 font-semibold text-slate-900">
                          {c.categoryName}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600">
                          {c.productCount}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                          {c.stockUnits}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                          {formatCurrency(c.inventoryCostValue, currency)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-emerald-700">
                          {formatCurrency(c.inventoryRetailValue, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Low-Stock Report */}
          <div className="rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-100 px-5 py-4">
              <h2 className="text-base font-semibold text-slate-900">Low-Stock & Restock Report</h2>
              <p className="text-xs text-slate-500">
                All SKUs currently at or below their minimum stock threshold
              </p>
            </div>
            {data.lowStockReport.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-slate-500">
                All SKUs are stocked above minimum levels.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="px-5 py-2.5">Product & SKU</th>
                      <th className="px-4 py-2.5">Category</th>
                      <th className="px-4 py-2.5 text-right">On Hand</th>
                      <th className="px-4 py-2.5 text-right">Min Level</th>
                      <th className="px-4 py-2.5 text-right">Purchase Cost</th>
                      <th className="px-5 py-2.5 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.lowStockReport.map((item) => (
                      <tr key={item.id}>
                        <td className="px-5 py-3">
                          <p className="font-medium text-slate-900">{item.name}</p>
                          <p className="font-mono text-xs text-slate-500">{item.sku}</p>
                        </td>
                        <td className="px-4 py-3 text-slate-600">{item.categoryName}</td>
                        <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-slate-900">
                          {item.quantity}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">
                          {item.minStockLevel}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                          {formatCurrency(item.purchasePrice, currency)}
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
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
