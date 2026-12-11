import type { AdminProfile, ReportsData } from '../types/index.ts';
import { formatCurrency, formatDate, formatDateTime, formatNumber } from './formatters.ts';

export interface ReportExportOptions {
  currency: string;
  dateFormat: string;
  adminProfile?: AdminProfile | null;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener noreferrer';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  window.setTimeout(() => {
    link.remove();
    URL.revokeObjectURL(url);
  }, 1500);
}

function buildReportFileSlug(data: ReportsData): string {
  const fromPart = data.from ? data.from.slice(0, 10) : 'start';
  const toPart = data.to ? data.to.slice(0, 10) : 'end';
  return `StockPilot-Report-${data.period}-${fromPart}-to-${toPart}`;
}

function escapeHtml(value: string | number | null | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeCsvCell(value: string | number | null | undefined): string {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function downloadReportPdf(
  data: ReportsData,
  options: ReportExportOptions
): Promise<string> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 42;
  const contentWidth = pageWidth - margin * 2;
  const { currency, dateFormat, adminProfile } = options;
  let y = 48;

  const ensureSpace = (neededHeight: number) => {
    if (y + neededHeight > pageHeight - 52) {
      doc.addPage();
      y = 48;
    }
  };

  const drawSectionHeading = (title: string, subtitle?: string) => {
    ensureSpace(44);
    y += 10;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.setTextColor(15, 23, 42);
    doc.text(title, margin, y);
    if (subtitle) {
      y += 13;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      doc.text(subtitle, margin, y);
    }
    y += 10;
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y, pageWidth - margin, y);
    y += 14;
  };

  // Header Brand Block
  doc.setFillColor(15, 23, 42);
  doc.rect(margin, y - 14, 24, 24, 'F');
  doc.setFillColor(16, 185, 129);
  doc.rect(margin + 5, y - 9, 14, 14, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(15, 23, 42);
  doc.text(adminProfile?.businessName || 'StockPilot General Store', margin + 32, y + 3);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(5, 150, 105);
  doc.text('ANALYTICS REPORT', pageWidth - margin, y + 3, { align: 'right' });

  y += 22;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  const addressLine = [adminProfile?.businessAddress, adminProfile?.city, adminProfile?.country]
    .filter(Boolean)
    .join(', ');
  doc.text(addressLine || 'StockPilot Business Operations', margin, y);
  doc.text(`Period: ${data.period.toUpperCase()}`, pageWidth - margin, y, { align: 'right' });

  y += 13;
  doc.text(adminProfile?.businessPhone || '', margin, y);
  doc.text(
    `Range: ${formatDate(data.from, dateFormat)} to ${formatDate(data.to, dateFormat)}`,
    pageWidth - margin,
    y,
    { align: 'right' }
  );

  y += 13;
  doc.setTextColor(100, 116, 139);
  doc.text(`Generated: ${formatDateTime(new Date(), dateFormat)}`, pageWidth - margin, y, {
    align: 'right',
  });

  y += 14;
  doc.setDrawColor(203, 213, 225);
  doc.line(margin, y, pageWidth - margin, y);
  y += 18;

  // Executive Summary Grid (4 boxes)
  const boxGap = 10;
  const boxW = (contentWidth - boxGap * 3) / 4;
  const boxH = 58;
  const summaryCards = [
    {
      label: 'Total Revenue',
      value: formatCurrency(data.summary.totalRevenue, currency),
      sub: `${data.summary.salesCount} sale(s)`,
      accent: [5, 150, 105] as const,
    },
    {
      label: 'Purchase Spend',
      value: formatCurrency(data.summary.totalPurchaseSpend, currency),
      sub: `${data.summary.purchaseCount} order(s)`,
      accent: [15, 23, 42] as const,
    },
    {
      label: 'Net Cashflow',
      value: formatCurrency(data.summary.netCashflow, currency),
      sub: `Avg order ${formatCurrency(data.summary.averageOrderValue, currency)}`,
      accent: data.summary.netCashflow >= 0 ? ([5, 150, 105] as const) : ([220, 38, 38] as const),
    },
    {
      label: 'Discounts Given',
      value: formatCurrency(data.summary.totalDiscounts, currency),
      sub: 'Selected date window',
      accent: [15, 23, 42] as const,
    },
  ];

  summaryCards.forEach((card, idx) => {
    const x = margin + idx * (boxW + boxGap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, y, boxW, boxH, 4, 4, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(card.label, x + 8, y + 15);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(card.accent[0], card.accent[1], card.accent[2]);
    doc.text(card.value, x + 8, y + 34, { maxWidth: boxW - 14 });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(card.sub, x + 8, y + 49, { maxWidth: boxW - 14 });
  });

  y += boxH + 16;

  // Section 1: Sales & Purchases Trend
  drawSectionHeading(
    `${data.period.charAt(0).toUpperCase() + data.period.slice(1)} Sales & Purchases Trend`,
    `${formatDate(data.from, dateFormat)} to ${formatDate(data.to, dateFormat)}`
  );
  if (data.trendSeries.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text('No trend transactions recorded for this period.', margin, y);
    y += 18;
  } else {
    ensureSpace(26);
    doc.setFillColor(241, 245, 249);
    doc.rect(margin, y - 10, contentWidth, 20, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.text('PERIOD', margin + 8, y + 3);
    doc.text('ORDERS', margin + 210, y + 3, { align: 'right' });
    doc.text('SALES REVENUE', margin + 355, y + 3, { align: 'right' });
    doc.text('PURCHASE COST', pageWidth - margin - 8, y + 3, { align: 'right' });
    y += 20;

    for (const row of data.trendSeries) {
      ensureSpace(18);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(15, 23, 42);
      doc.text(row.label, margin + 8, y);
      doc.text(formatNumber(row.orders), margin + 210, y, { align: 'right' });
      doc.text(formatCurrency(row.revenue, currency), margin + 355, y, { align: 'right' });
      doc.text(formatCurrency(row.purchases, currency), pageWidth - margin - 8, y, {
        align: 'right',
      });
      y += 16;
      doc.setDrawColor(241, 245, 249);
      doc.line(margin, y - 5, pageWidth - margin, y - 5);
    }
    y += 6;
  }

  // Section 2: Top-Selling Products
  drawSectionHeading('Top-Selling Products');
  if (data.bestSelling.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text('No product sales recorded in this date window.', margin, y);
    y += 18;
  } else {
    ensureSpace(26);
    doc.setFillColor(241, 245, 249);
    doc.rect(margin, y - 10, contentWidth, 20, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.text('PRODUCT / SKU', margin + 8, y + 3);
    doc.text('CATEGORY', margin + 255, y + 3);
    doc.text('UNITS SOLD', margin + 375, y + 3, { align: 'right' });
    doc.text('REVENUE', pageWidth - margin - 8, y + 3, { align: 'right' });
    y += 20;

    for (const item of data.bestSelling) {
      ensureSpace(22);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(15, 23, 42);
      doc.text(`${item.name.slice(0, 38)} (${item.sku})`, margin + 8, y);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.text(item.categoryName.slice(0, 18), margin + 255, y);
      doc.setTextColor(15, 23, 42);
      doc.text(formatNumber(item.unitsSold), margin + 375, y, { align: 'right' });
      doc.setFont('helvetica', 'bold');
      doc.text(formatCurrency(item.revenue, currency), pageWidth - margin - 8, y, {
        align: 'right',
      });
      y += 18;
      doc.setDrawColor(241, 245, 249);
      doc.line(margin, y - 6, pageWidth - margin, y - 6);
    }
    y += 6;
  }

  // Section 3: Inventory Valuation by Category
  drawSectionHeading('Inventory Valuation Report');
  if (data.categoryBreakdown.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text('No category inventory data available.', margin, y);
    y += 18;
  } else {
    ensureSpace(26);
    doc.setFillColor(241, 245, 249);
    doc.rect(margin, y - 10, contentWidth, 20, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.text('CATEGORY', margin + 8, y + 3);
    doc.text('SKUS', margin + 215, y + 3, { align: 'right' });
    doc.text('UNITS', margin + 275, y + 3, { align: 'right' });
    doc.text('COST VALUE', margin + 390, y + 3, { align: 'right' });
    doc.text('RETAIL VALUE', pageWidth - margin - 8, y + 3, { align: 'right' });
    y += 20;

    for (const c of data.categoryBreakdown) {
      ensureSpace(18);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(15, 23, 42);
      doc.text(c.categoryName.slice(0, 28), margin + 8, y);
      doc.setFont('helvetica', 'normal');
      doc.text(formatNumber(c.productCount), margin + 215, y, { align: 'right' });
      doc.text(formatNumber(c.stockUnits), margin + 275, y, { align: 'right' });
      doc.text(formatCurrency(c.inventoryCostValue, currency), margin + 390, y, {
        align: 'right',
      });
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(5, 150, 105);
      doc.text(formatCurrency(c.inventoryRetailValue, currency), pageWidth - margin - 8, y, {
        align: 'right',
      });
      y += 16;
      doc.setDrawColor(241, 245, 249);
      doc.line(margin, y - 5, pageWidth - margin, y - 5);
    }
    y += 6;
  }

  // Section 4: Low-Stock & Restock Alerts
  drawSectionHeading(
    'Low-Stock & Restock Report',
    'SKUs currently at or below their minimum stock level'
  );
  if (data.lowStockReport.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(5, 150, 105);
    doc.text('All SKUs are stocked above minimum levels.', margin, y);
    y += 18;
  } else {
    ensureSpace(26);
    doc.setFillColor(241, 245, 249);
    doc.rect(margin, y - 10, contentWidth, 20, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.text('PRODUCT / SKU', margin + 8, y + 3);
    doc.text('CATEGORY', margin + 235, y + 3);
    doc.text('ON HAND', margin + 345, y + 3, { align: 'right' });
    doc.text('MIN', margin + 395, y + 3, { align: 'right' });
    doc.text('UNIT COST', pageWidth - margin - 8, y + 3, { align: 'right' });
    y += 20;

    for (const item of data.lowStockReport) {
      ensureSpace(18);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(15, 23, 42);
      doc.text(`${item.name.slice(0, 32)} (${item.sku})`, margin + 8, y);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.text(item.categoryName.slice(0, 16), margin + 235, y);
      doc.setTextColor(item.quantity === 0 ? 220 : 180, item.quantity === 0 ? 38 : 83, 9);
      doc.text(String(item.quantity), margin + 345, y, { align: 'right' });
      doc.setTextColor(100, 116, 139);
      doc.text(String(item.minStockLevel), margin + 395, y, { align: 'right' });
      doc.setTextColor(15, 23, 42);
      doc.text(formatCurrency(item.purchasePrice, currency), pageWidth - margin - 8, y, {
        align: 'right',
      });
      y += 16;
      doc.setDrawColor(241, 245, 249);
      doc.line(margin, y - 5, pageWidth - margin, y - 5);
    }
  }

  // Page numbers footer
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `Generated by StockPilot · Page ${p} of ${totalPages}`,
      pageWidth / 2,
      pageHeight - 24,
      { align: 'center' }
    );
  }

  const filename = `${buildReportFileSlug(data)}.pdf`;
  const pdfBlob = doc.output('blob');
  triggerBlobDownload(pdfBlob, filename);
  return filename;
}

export function downloadReportCsv(data: ReportsData, options: ReportExportOptions): string {
  const { currency, dateFormat } = options;
  const lines: string[] = [];

  lines.push(['StockPilot Business & Analytics Report', data.period.toUpperCase()].map(escapeCsvCell).join(','));
  lines.push(
    [
      'Date Range',
      `${formatDate(data.from, dateFormat)} to ${formatDate(data.to, dateFormat)}`,
      'Currency',
      currency,
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  lines.push('');

  lines.push('EXECUTIVE SUMMARY');
  lines.push(['Metric', 'Value'].map(escapeCsvCell).join(','));
  lines.push(['Total Revenue', data.summary.totalRevenue.toFixed(2)].map(escapeCsvCell).join(','));
  lines.push(['Sales Count', data.summary.salesCount].map(escapeCsvCell).join(','));
  lines.push(['Average Order Value', data.summary.averageOrderValue.toFixed(2)].map(escapeCsvCell).join(','));
  lines.push(['Total Purchase Spend', data.summary.totalPurchaseSpend.toFixed(2)].map(escapeCsvCell).join(','));
  lines.push(['Purchase Orders Count', data.summary.purchaseCount].map(escapeCsvCell).join(','));
  lines.push(['Net Cashflow', data.summary.netCashflow.toFixed(2)].map(escapeCsvCell).join(','));
  lines.push(['Total Discounts Given', data.summary.totalDiscounts.toFixed(2)].map(escapeCsvCell).join(','));
  lines.push('');

  lines.push('SALES & PURCHASES TREND');
  lines.push(['Period', 'Orders', `Sales Revenue (${currency})`, `Purchase Cost (${currency})`].map(escapeCsvCell).join(','));
  for (const row of data.trendSeries) {
    lines.push([row.label, row.orders, row.revenue.toFixed(2), row.purchases.toFixed(2)].map(escapeCsvCell).join(','));
  }
  lines.push('');

  lines.push('TOP-SELLING PRODUCTS');
  lines.push(['Product Name', 'SKU', 'Category', 'Units Sold', `Revenue (${currency})`, 'Current Stock'].map(escapeCsvCell).join(','));
  for (const item of data.bestSelling) {
    lines.push(
      [item.name, item.sku, item.categoryName, item.unitsSold, item.revenue.toFixed(2), item.currentStock]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  lines.push('');

  lines.push('INVENTORY VALUATION BY CATEGORY');
  lines.push(['Category', 'SKUs', 'Units', `Cost Value (${currency})`, `Retail Value (${currency})`].map(escapeCsvCell).join(','));
  for (const c of data.categoryBreakdown) {
    lines.push(
      [
        c.categoryName,
        c.productCount,
        c.stockUnits,
        c.inventoryCostValue.toFixed(2),
        c.inventoryRetailValue.toFixed(2),
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  lines.push('');

  lines.push('LOW-STOCK & RESTOCK REPORT');
  lines.push(['Product Name', 'SKU', 'Category', 'On Hand', 'Min Level', `Purchase Cost (${currency})`].map(escapeCsvCell).join(','));
  for (const item of data.lowStockReport) {
    lines.push(
      [
        item.name,
        item.sku,
        item.categoryName,
        item.quantity,
        item.minStockLevel,
        Number(item.purchasePrice).toFixed(2),
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  const filename = `${buildReportFileSlug(data)}.csv`;
  const csvBlob = new Blob([`\uFEFF${lines.join('\r\n')}`], {
    type: 'text/csv;charset=utf-8;',
  });
  triggerBlobDownload(csvBlob, filename);
  return filename;
}

function buildPrintableReportHtml(data: ReportsData, options: ReportExportOptions): string {
  const { currency, dateFormat, adminProfile } = options;
  const businessName = escapeHtml(adminProfile?.businessName || 'StockPilot General Store');
  const address = escapeHtml(
    [adminProfile?.businessAddress, adminProfile?.city, adminProfile?.country]
      .filter(Boolean)
      .join(', ')
  );
  const phone = escapeHtml(adminProfile?.businessPhone || '');
  const rangeText = `${escapeHtml(formatDate(data.from, dateFormat))} – ${escapeHtml(
    formatDate(data.to, dateFormat)
  )}`;

  const trendRows = data.trendSeries.length
    ? data.trendSeries
        .map(
          (r) => `<tr>
            <td>${escapeHtml(r.label)}</td>
            <td class="num">${escapeHtml(formatNumber(r.orders))}</td>
            <td class="num">${escapeHtml(formatCurrency(r.revenue, currency))}</td>
            <td class="num">${escapeHtml(formatCurrency(r.purchases, currency))}</td>
          </tr>`
        )
        .join('')
    : `<tr><td colspan="4" class="empty">No transactions in selected period.</td></tr>`;

  const bestSellingRows = data.bestSelling.length
    ? data.bestSelling
        .map(
          (b) => `<tr>
            <td><strong>${escapeHtml(b.name)}</strong><div class="sku">${escapeHtml(b.sku)}</div></td>
            <td>${escapeHtml(b.categoryName)}</td>
            <td class="num">${escapeHtml(formatNumber(b.unitsSold))}</td>
            <td class="num strong">${escapeHtml(formatCurrency(b.revenue, currency))}</td>
          </tr>`
        )
        .join('')
    : `<tr><td colspan="4" class="empty">No product sales recorded in selected window.</td></tr>`;

  const categoryRows = data.categoryBreakdown.length
    ? data.categoryBreakdown
        .map(
          (c) => `<tr>
            <td><strong>${escapeHtml(c.categoryName)}</strong></td>
            <td class="num">${escapeHtml(formatNumber(c.productCount))}</td>
            <td class="num">${escapeHtml(formatNumber(c.stockUnits))}</td>
            <td class="num">${escapeHtml(formatCurrency(c.inventoryCostValue, currency))}</td>
            <td class="num emerald">${escapeHtml(formatCurrency(c.inventoryRetailValue, currency))}</td>
          </tr>`
        )
        .join('')
    : `<tr><td colspan="5" class="empty">No category inventory data available.</td></tr>`;

  const lowStockRows = data.lowStockReport.length
    ? data.lowStockReport
        .map(
          (item) => `<tr>
            <td><strong>${escapeHtml(item.name)}</strong><div class="sku">${escapeHtml(item.sku)}</div></td>
            <td>${escapeHtml(item.categoryName)}</td>
            <td class="num ${item.quantity === 0 ? 'danger' : 'warn'}">${escapeHtml(item.quantity)}</td>
            <td class="num">${escapeHtml(item.minStockLevel)}</td>
            <td class="num">${escapeHtml(formatCurrency(item.purchasePrice, currency))}</td>
          </tr>`
        )
        .join('')
    : `<tr><td colspan="5" class="empty">All SKUs are stocked above minimum levels.</td></tr>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>StockPilot Report (${escapeHtml(data.period.toUpperCase())})</title>
  <style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 0; padding: 0; font-size: 11px; line-height: 1.45; background: #fff; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 16px; }
    .brand { font-size: 18px; font-weight: 800; color: #0f172a; }
    .meta { color: #475569; font-size: 10px; margin-top: 3px; }
    .title-right { text-align: right; }
    .badge { font-size: 11px; font-weight: 800; color: #059669; letter-spacing: 0.05em; text-transform: uppercase; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 18px; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; background: #f8fafc; break-inside: avoid; }
    .kpi-label { font-size: 9.5px; font-weight: 700; color: #64748b; text-transform: uppercase; }
    .kpi-val { font-size: 14px; font-weight: 800; margin-top: 4px; color: #0f172a; }
    .kpi-val.emerald { color: #059669; }
    .kpi-val.danger { color: #dc2626; }
    .kpi-sub { font-size: 9.5px; color: #64748b; margin-top: 3px; }
    h2 { font-size: 12.5px; font-weight: 700; margin: 18px 0 6px; padding-bottom: 4px; border-bottom: 1px solid #e2e8f0; color: #0f172a; break-after: avoid; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 12px; font-size: 10.5px; }
    th { background: #f1f5f9; color: #334155; text-align: left; font-weight: 700; padding: 6px 8px; border-bottom: 1px solid #cbd5e1; }
    td { padding: 6px 8px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
    tr { break-inside: avoid; }
    th.num, td.num { text-align: right; font-variant-numeric: tabular-nums; }
    .sku { font-family: ui-monospace, SFMono-Regular, monospace; font-size: 9.5px; color: #64748b; }
    .strong { font-weight: 700; }
    .emerald { color: #059669; font-weight: 700; }
    .danger { color: #dc2626; font-weight: 700; }
    .warn { color: #b45309; font-weight: 700; }
    .empty { text-align: center; color: #64748b; padding: 12px; }
    .footer { margin-top: 20px; padding-top: 8px; border-top: 1px solid #e2e8f0; text-align: center; font-size: 9.5px; color: #94a3b8; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">${businessName}</div>
      ${address ? `<div class="meta">${address}</div>` : ''}
      ${phone ? `<div class="meta">${phone}</div>` : ''}
    </div>
    <div class="title-right">
      <div class="badge">Business &amp; Analytics Report (${escapeHtml(data.period.toUpperCase())})</div>
      <div class="meta">Period: ${rangeText}</div>
      <div class="meta">Generated: ${escapeHtml(formatDateTime(new Date(), dateFormat))}</div>
    </div>
  </div>

  <div class="kpis">
    <div class="kpi">
      <div class="kpi-label">Total Revenue</div>
      <div class="kpi-val emerald">${escapeHtml(formatCurrency(data.summary.totalRevenue, currency))}</div>
      <div class="kpi-sub">${escapeHtml(data.summary.salesCount)} sale(s) · Avg ${escapeHtml(formatCurrency(data.summary.averageOrderValue, currency))}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Purchase Spend</div>
      <div class="kpi-val">${escapeHtml(formatCurrency(data.summary.totalPurchaseSpend, currency))}</div>
      <div class="kpi-sub">${escapeHtml(data.summary.purchaseCount)} purchase order(s)</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Net Cashflow</div>
      <div class="kpi-val ${data.summary.netCashflow >= 0 ? 'emerald' : 'danger'}">${escapeHtml(formatCurrency(data.summary.netCashflow, currency))}</div>
      <div class="kpi-sub">Revenue minus purchase spend</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Total Discounts</div>
      <div class="kpi-val">${escapeHtml(formatCurrency(data.summary.totalDiscounts, currency))}</div>
      <div class="kpi-sub">Across selected window</div>
    </div>
  </div>

  <h2>${escapeHtml(data.period.toUpperCase())} Sales &amp; Purchases Trend</h2>
  <table>
    <thead><tr><th>Period</th><th class="num">Orders</th><th class="num">Sales Revenue</th><th class="num">Purchase Cost</th></tr></thead>
    <tbody>${trendRows}</tbody>
  </table>

  <h2>Top-Selling Products</h2>
  <table>
    <thead><tr><th>Product &amp; SKU</th><th>Category</th><th class="num">Units Sold</th><th class="num">Revenue</th></tr></thead>
    <tbody>${bestSellingRows}</tbody>
  </table>

  <h2>Inventory Valuation by Category</h2>
  <table>
    <thead><tr><th>Category</th><th class="num">SKUs</th><th class="num">Units</th><th class="num">Cost Value</th><th class="num">Retail Value</th></tr></thead>
    <tbody>${categoryRows}</tbody>
  </table>

  <h2>Low-Stock &amp; Restock Report</h2>
  <table>
    <thead><tr><th>Product &amp; SKU</th><th>Category</th><th class="num">On Hand</th><th class="num">Min Level</th><th class="num">Purchase Cost</th></tr></thead>
    <tbody>${lowStockRows}</tbody>
  </table>

  <div class="footer">Generated by StockPilot · ${businessName}</div>
</body>
</html>`;
}

export async function printReportDocument(
  data: ReportsData,
  options: ReportExportOptions
): Promise<'printed' | 'pdf_fallback'> {
  const html = buildPrintableReportHtml(data, options);

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';

  const cleanup = () => {
    window.setTimeout(() => {
      iframe.remove();
    }, 1000);
  };

  return new Promise<'printed' | 'pdf_fallback'>((resolve, reject) => {
    let settled = false;

    const finish = (result: 'printed' | 'pdf_fallback') => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };

    iframe.onload = () => {
      try {
        const win = iframe.contentWindow;
        if (!win) {
          throw new Error('Print frame unavailable.');
        }

        let printEventTriggered = false;
        const markTriggered = () => {
          printEventTriggered = true;
        };
        win.addEventListener('beforeprint', markTriggered, { once: true });
        win.addEventListener('afterprint', () => finish('printed'), { once: true });

        const startedAt = performance.now();
        win.focus();
        win.print();
        const elapsed = performance.now() - startedAt;

        // If print() blocked synchronously (e.g. iframe without allow-modals), fall back cleanly to PDF download
        if (printEventTriggered || elapsed >= 45) {
          window.setTimeout(() => finish('printed'), 400);
          return;
        }

        window.setTimeout(async () => {
          if (settled) return;
          if (printEventTriggered) {
            finish('printed');
            return;
          }
          try {
            await downloadReportPdf(data, options);
            finish('pdf_fallback');
          } catch (pdfErr) {
            cleanup();
            if (!settled) {
              settled = true;
              reject(pdfErr);
            }
          }
        }, 180);
      } catch {
        downloadReportPdf(data, options)
          .then(() => finish('pdf_fallback'))
          .catch((pdfErr) => {
            cleanup();
            if (!settled) {
              settled = true;
              reject(pdfErr);
            }
          });
      }
    };

    iframe.srcdoc = html;
    document.body.appendChild(iframe);
  });
}
