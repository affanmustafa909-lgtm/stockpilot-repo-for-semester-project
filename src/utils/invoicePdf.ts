import type { OnlineOrderDetail, SaleDetail } from '../types/index.ts';
import { formatCurrency, formatDateTime } from './formatters.ts';
import { triggerBlobDownload } from './reportExport.ts';

export async function downloadInvoicePdf(
  invoice: SaleDetail,
  currency = 'PKR',
  dateFormat = 'DD-MM-YYYY'
) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 48;
  let y = 52;

  // Brand header bar
  doc.setFillColor(15, 23, 42); // Dark Navy #0F172A
  doc.rect(margin, y - 16, 28, 28, 'F');
  doc.setFillColor(16, 185, 129); // Emerald #10B981
  doc.rect(margin + 6, y - 10, 16, 16, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(15, 23, 42);
  doc.text('StockPilot', margin + 38, y + 4);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(5, 150, 105);
  doc.text('INVOICE', pageWidth - margin, y + 4, { align: 'right' });

  const effectiveFormat = dateFormat || invoice.business.dateFormat || 'DD-MM-YYYY';
  const cityCountry = [invoice.business.city, invoice.business.country].filter(Boolean).join(', ');
  const fullAddress = [invoice.business.businessAddress, cityCountry].filter(Boolean).join(', ');

  y += 28;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(invoice.business.businessName || 'StockPilot General Store', margin, y);
  doc.text(`Invoice #: ${invoice.invoiceNumber}`, pageWidth - margin, y, { align: 'right' });

  y += 14;
  doc.text(fullAddress, margin, y);
  doc.text(`Date: ${formatDateTime(invoice.saleDate, effectiveFormat)}`, pageWidth - margin, y, {
    align: 'right',
  });

  y += 14;
  doc.text(invoice.business.businessPhone || '', margin, y);
  doc.text(`Payment: ${invoice.paymentMethod}`, pageWidth - margin, y, { align: 'right' });

  y += 24;
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageWidth - margin, y);

  // Bill To section
  y += 22;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text('BILLED TO', margin, y);

  y += 15;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(invoice.customerName || 'Walk-in Customer', margin, y);

  if (invoice.customerEmail) {
    y += 14;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    doc.text(invoice.customerEmail, margin, y);
  }

  // Table header
  y += 28;
  doc.setFillColor(241, 245, 249);
  doc.rect(margin, y - 14, pageWidth - margin * 2, 24, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  doc.text('ITEM / SKU', margin + 10, y + 2);
  doc.text('QTY', pageWidth - margin - 180, y + 2, { align: 'right' });
  doc.text('UNIT PRICE', pageWidth - margin - 95, y + 2, { align: 'right' });
  doc.text('SUBTOTAL', pageWidth - margin - 10, y + 2, { align: 'right' });

  y += 24;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);

  for (const item of invoice.items) {
    if (y > 720) {
      doc.addPage();
      y = 56;
    }
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.text(item.productName.slice(0, 44), margin + 10, y);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.setFontSize(8.5);
    doc.text(item.sku, margin + 10, y + 12);

    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(String(item.quantity), pageWidth - margin - 180, y + 4, { align: 'right' });
    doc.text(formatCurrency(item.unitPrice, currency), pageWidth - margin - 95, y + 4, {
      align: 'right',
    });
    doc.setFont('helvetica', 'bold');
    doc.text(formatCurrency(item.lineTotal, currency), pageWidth - margin - 10, y + 4, {
      align: 'right',
    });

    y += 28;
    doc.setDrawColor(241, 245, 249);
    doc.line(margin, y - 8, pageWidth - margin, y - 8);
  }

  // Summary block
  y += 14;
  const summaryX = pageWidth - margin - 205;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text('Subtotal', summaryX, y);
  doc.setTextColor(15, 23, 42);
  doc.text(formatCurrency(invoice.subtotal, currency), pageWidth - margin - 10, y, {
    align: 'right',
  });

  y += 18;
  doc.setTextColor(71, 85, 105);
  doc.text('Discount', summaryX, y);
  doc.setTextColor(15, 23, 42);
  doc.text(`-${formatCurrency(invoice.discount, currency)}`, pageWidth - margin - 10, y, {
    align: 'right',
  });

  const taxRateNum = Number(invoice.taxRate ?? 0);
  const taxAmountNum = Number(invoice.taxAmount ?? 0);
  y += 18;
  doc.setTextColor(71, 85, 105);
  doc.text(`Tax (${taxRateNum.toFixed(2)}%)`, summaryX, y);
  doc.setTextColor(15, 23, 42);
  doc.text(formatCurrency(taxAmountNum, currency), pageWidth - margin - 10, y, {
    align: 'right',
  });

  y += 12;
  doc.setDrawColor(203, 213, 225);
  doc.line(summaryX, y, pageWidth - margin, y);

  y += 20;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('Grand Total', summaryX, y);
  doc.setTextColor(5, 150, 105);
  doc.text(formatCurrency(invoice.totalAmount, currency), pageWidth - margin - 10, y, {
    align: 'right',
  });

  if (invoice.notes) {
    y += 34;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text('NOTES', margin, y);
    y += 14;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(invoice.notes, margin, y, { maxWidth: pageWidth - margin * 2 });
  }

  // Footer
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `Generated by StockPilot · ${invoice.business.businessName || 'StockPilot General Store'}`,
    pageWidth / 2,
    800,
    { align: 'center' }
  );

  triggerBlobDownload(doc.output('blob'), `${invoice.invoiceNumber}.pdf`);
}

export async function downloadOnlineOrderPdf(order: OnlineOrderDetail, currency = 'PKR') {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 48;
  let y = 52;

  doc.setFillColor(15, 23, 42);
  doc.rect(margin, y - 16, 28, 28, 'F');
  doc.setFillColor(16, 185, 129);
  doc.rect(margin + 6, y - 10, 16, 16, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(15, 23, 42);
  doc.text('StockPilot Online', margin + 38, y + 4);

  doc.setFontSize(16);
  doc.setTextColor(5, 150, 105);
  doc.text('ORDER RECEIPT', pageWidth - margin, y + 4, { align: 'right' });

  const cityCountry = [order.business.city, order.business.country].filter(Boolean).join(', ');
  const fullAddress = [order.business.businessAddress, cityCountry].filter(Boolean).join(', ');

  y += 28;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(order.business.businessName || 'StockPilot General Store', margin, y);
  doc.text(`Order #: ${order.orderNumber}`, pageWidth - margin, y, { align: 'right' });

  y += 14;
  doc.text(fullAddress, margin, y);
  doc.text(`Date: ${formatDateTime(order.createdAt, 'DD-MM-YYYY')}`, pageWidth - margin, y, {
    align: 'right',
  });

  y += 14;
  doc.text(order.business.businessPhone || '', margin, y);
  doc.text(
    `Payment: ${order.paymentMethod} (${order.paymentStatus.replace(/_/g, ' ').toUpperCase()})`,
    pageWidth - margin,
    y,
    { align: 'right' }
  );

  y += 22;
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageWidth - margin, y);

  y += 22;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text('DELIVER TO', margin, y);
  doc.text('DISPATCH DETAILS', pageWidth / 2 + 20, y);

  y += 15;
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(order.customerName, margin, y);
  doc.text(`Status: ${order.orderStatus}`, pageWidth / 2 + 20, y);

  y += 14;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`${order.customerPhone} · ${order.customerEmail}`, margin, y);
  doc.text(`Courier: ${order.courierName}`, pageWidth / 2 + 20, y);

  y += 14;
  doc.text(`${order.deliveryAddress}, ${order.city}`, margin, y, {
    maxWidth: pageWidth / 2 - margin,
  });
  doc.text(
    order.trackingNumber ? `Tracking: ${order.trackingNumber}` : `Delivery: ${order.deliveryType}`,
    pageWidth / 2 + 20,
    y
  );

  y += 32;
  doc.setFillColor(241, 245, 249);
  doc.rect(margin, y - 14, pageWidth - margin * 2, 24, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  doc.text('ITEM / SKU', margin + 10, y + 2);
  doc.text('QTY', pageWidth - margin - 180, y + 2, { align: 'right' });
  doc.text('UNIT PRICE', pageWidth - margin - 95, y + 2, { align: 'right' });
  doc.text('TOTAL', pageWidth - margin - 10, y + 2, { align: 'right' });

  y += 24;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);

  for (const item of order.items) {
    if (y > 710) {
      doc.addPage();
      y = 56;
    }
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(item.productName.slice(0, 44), margin + 10, y);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(item.sku, margin + 10, y + 12);

    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(String(item.quantity), pageWidth - margin - 180, y + 4, { align: 'right' });
    doc.text(formatCurrency(item.unitPrice, currency), pageWidth - margin - 95, y + 4, {
      align: 'right',
    });
    doc.setFont('helvetica', 'bold');
    doc.text(formatCurrency(item.lineTotal, currency), pageWidth - margin - 10, y + 4, {
      align: 'right',
    });

    y += 28;
    doc.setDrawColor(241, 245, 249);
    doc.line(margin, y - 8, pageWidth - margin, y - 8);
  }

  y += 14;
  const summaryX = pageWidth - margin - 205;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text('Items Subtotal', summaryX, y);
  doc.setTextColor(15, 23, 42);
  doc.text(formatCurrency(order.subtotal, currency), pageWidth - margin - 10, y, {
    align: 'right',
  });

  y += 18;
  doc.setTextColor(71, 85, 105);
  doc.text('Delivery Fee', summaryX, y);
  doc.setTextColor(15, 23, 42);
  doc.text(formatCurrency(order.deliveryCharge, currency), pageWidth - margin - 10, y, {
    align: 'right',
  });

  if (Number(order.discountAmount) > 0) {
    y += 18;
    doc.setTextColor(71, 85, 105);
    doc.text(`Discount${order.couponCode ? ` (${order.couponCode})` : ''}`, summaryX, y);
    doc.setTextColor(5, 150, 105);
    doc.text(`-${formatCurrency(order.discountAmount, currency)}`, pageWidth - margin - 10, y, {
      align: 'right',
    });
  }

  y += 12;
  doc.setDrawColor(203, 213, 225);
  doc.line(summaryX, y, pageWidth - margin, y);

  y += 20;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('Payable Total', summaryX, y);
  doc.setTextColor(5, 150, 105);
  doc.text(formatCurrency(order.totalAmount, currency), pageWidth - margin - 10, y, {
    align: 'right',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `Thank you for shopping at ${order.business.businessName || 'StockPilot General Store'}`,
    pageWidth / 2,
    800,
    { align: 'center' }
  );

  triggerBlobDownload(doc.output('blob'), `${order.orderNumber}.pdf`);
}

