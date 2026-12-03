import { useEffect, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { Modal } from '../../components/ui/Modal.tsx';
import { Logo } from '../../components/ui/Logo.tsx';
import { apiRequest } from '../../services/apiClient.ts';
import type { SaleDetail } from '../../types/index.ts';
import { formatCurrency, formatDateTime } from '../../utils/formatters.ts';
import { downloadInvoicePdf } from '../../utils/invoicePdf.ts';
import { useToast } from '../../contexts/ToastContext.tsx';

interface InvoiceModalProps {
  saleId: string | null;
  currency: string;
  dateFormat?: string;
  onClose: () => void;
}

export function InvoiceModal({
  saleId,
  currency,
  dateFormat = 'DD-MM-YYYY',
  onClose,
}: InvoiceModalProps) {
  const [invoice, setInvoice] = useState<SaleDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const { showToast } = useToast();

  useEffect(() => {
    if (!saleId) {
      setInvoice(null);
      return;
    }
    let active = true;
    setLoading(true);
    apiRequest<SaleDetail>(`/api/sales/${saleId}`)
      .then((data) => {
        if (active) setInvoice(data);
      })
      .catch((err) => {
        if (active) {
          showToast(err instanceof Error ? err.message : 'Failed to load invoice.', 'error');
          onClose();
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [saleId, onClose, showToast]);

  const handlePrint = () => {
    window.print();
  };

  const effectiveCurrency = currency || invoice?.business.currency || 'PKR';
  const effectiveDateFormat = dateFormat || invoice?.business.dateFormat || 'DD-MM-YYYY';

  const handleDownloadPdf = async () => {
    if (!invoice) return;
    await downloadInvoicePdf(invoice, effectiveCurrency, effectiveDateFormat);
    showToast(`Downloaded ${invoice.invoiceNumber}.pdf`, 'success');
  };

  return (
    <Modal
      open={Boolean(saleId)}
      onClose={onClose}
      title={invoice ? `Invoice ${invoice.invoiceNumber}` : 'Loading Invoice...'}
      maxWidth="2xl"
    >
      {loading || !invoice ? (
        <div className="space-y-4 py-8">
          <div className="h-6 w-48 animate-pulse rounded bg-slate-100" />
          <div className="h-40 animate-pulse rounded-lg bg-slate-100" />
        </div>
      ) : (
        <div>
          <div className="no-print mb-5 flex flex-wrap items-center justify-end gap-2.5 border-b border-slate-200 pb-4">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
            >
              <Printer className="h-4 w-4" />
              Print Invoice
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-700"
            >
              <Download className="h-4 w-4" />
              Download PDF
            </button>
          </div>

          <div className="print-container rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-6 border-b border-slate-200 pb-6">
              <div>
                <Logo size="md" />
                <div className="mt-3 space-y-0.5 text-xs text-slate-600">
                  <p className="font-semibold text-slate-800">{invoice.business.businessName}</p>
                  <p>{invoice.business.businessAddress}</p>
                  {(invoice.business.city || invoice.business.country) && (
                    <p>
                      {[invoice.business.city, invoice.business.country].filter(Boolean).join(', ')}
                    </p>
                  )}
                  <p>{invoice.business.businessPhone}</p>
                </div>
              </div>

              <div className="text-left sm:text-right">
                <p className="text-xs font-semibold tracking-wider text-emerald-700 uppercase">
                  Sales Invoice
                </p>
                <p className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums">
                  {invoice.invoiceNumber}
                </p>
                <div className="mt-2 space-y-0.5 text-xs text-slate-600">
                  <p>Date: {formatDateTime(invoice.saleDate, effectiveDateFormat)}</p>
                  <p>Payment Method: {invoice.paymentMethod}</p>
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-slate-500">Billed To</p>
                <p className="mt-1 text-sm font-semibold text-slate-900">
                  {invoice.customerName || 'Walk-in Customer'}
                </p>
                {invoice.customerEmail && (
                  <p className="text-xs text-slate-600">{invoice.customerEmail}</p>
                )}
              </div>
              {invoice.notes && (
                <div className="max-w-xs text-left sm:text-right">
                  <p className="text-xs font-semibold text-slate-500">Order Notes</p>
                  <p className="mt-1 text-xs text-slate-600">{invoice.notes}</p>
                </div>
              )}
            </div>

            <div className="mt-6 overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-4 py-2.5">Product</th>
                    <th className="px-4 py-2.5 text-right">Qty</th>
                    <th className="px-4 py-2.5 text-right">Unit Price</th>
                    <th className="px-4 py-2.5 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {invoice.items.map((item) => (
                    <tr key={item.id}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{item.productName}</p>
                        <p className="font-mono text-xs text-slate-500">{item.sku}</p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                        {item.quantity}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                        {formatCurrency(item.unitPrice, effectiveCurrency)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {formatCurrency(item.lineTotal, effectiveCurrency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-6 flex justify-end">
              <div className="w-full max-w-xs space-y-2 text-sm">
                <div className="flex items-center justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums text-slate-900">
                    {formatCurrency(invoice.subtotal, effectiveCurrency)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span>Discount</span>
                  <span className="font-mono tabular-nums text-slate-900">
                    -{formatCurrency(invoice.discount, effectiveCurrency)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span>Tax ({Number(invoice.taxRate ?? 0).toFixed(2)}%)</span>
                  <span className="font-mono tabular-nums text-slate-900">
                    {formatCurrency(invoice.taxAmount ?? 0, effectiveCurrency)}
                  </span>
                </div>
                <div className="flex items-center justify-between border-t border-slate-200 pt-2.5 text-base font-bold text-slate-900">
                  <span>Grand Total</span>
                  <span className="font-mono tabular-nums text-emerald-700">
                    {formatCurrency(invoice.totalAmount, effectiveCurrency)}
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-8 border-t border-slate-100 pt-4 text-center text-xs text-slate-400">
              Thank you for your business · Generated by StockPilot
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
