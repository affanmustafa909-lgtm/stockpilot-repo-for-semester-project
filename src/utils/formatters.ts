export const PK_TIMEZONE = 'Asia/Karachi';

export function formatCurrency(amount: number | string, currency = 'PKR'): string {
  const numeric = typeof amount === 'string' ? Number.parseFloat(amount) : amount;
  const safeValue = Number.isFinite(numeric) ? numeric : 0;
  const activeCurrency = currency || 'PKR';

  if (activeCurrency === 'PKR') {
    const sign = safeValue < 0 ? '-' : '';
    const formatted = new Intl.NumberFormat('en-PK', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(Math.abs(safeValue));
    return `${sign}Rs. ${formatted}`;
  }

  try {
    return new Intl.NumberFormat('en-PK', {
      style: 'currency',
      currency: activeCurrency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(safeValue);
  } catch {
    const sign = safeValue < 0 ? '-' : '';
    return `${sign}Rs. ${Math.abs(safeValue).toFixed(2)}`;
  }
}

export function formatCompactCurrency(amount: number | string, currency = 'PKR'): string {
  const numeric = typeof amount === 'string' ? Number.parseFloat(amount) : amount;
  const safeValue = Number.isFinite(numeric) ? numeric : 0;
  const activeCurrency = currency || 'PKR';
  const sign = safeValue < 0 ? '-' : '';
  const abs = Math.abs(safeValue);

  const prefix =
    activeCurrency === 'PKR'
      ? 'Rs. '
      : activeCurrency === 'USD'
        ? '$'
        : activeCurrency === 'EUR'
          ? '€'
          : activeCurrency === 'GBP'
            ? '£'
            : `${activeCurrency} `;

  if (abs >= 1_000_000) {
    return `${sign}${prefix}${(abs / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  }
  if (abs >= 1_000) {
    const kVal = abs / 1_000;
    return `${sign}${prefix}${abs < 10_000 ? kVal.toFixed(1).replace(/\.0$/, '') : Math.round(kVal)}k`;
  }
  return `${sign}${prefix}${Math.round(abs)}`;
}

export function formatNumber(value: number | string): string {
  const numeric = typeof value === 'string' ? Number(value) : value;
  const safeValue = Number.isFinite(numeric) ? numeric : 0;
  return new Intl.NumberFormat('en-PK').format(safeValue);
}

function getKarachiDateParts(d: Date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: PK_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);

  const day = parts.find((p) => p.type === 'day')?.value || '01';
  const month = parts.find((p) => p.type === 'month')?.value || '01';
  const year = parts.find((p) => p.type === 'year')?.value || '2026';
  return { day, month, year };
}

export function formatDate(value: string | Date, dateFormat = 'DD-MM-YYYY'): string {
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '—';

  const { day, month, year } = getKarachiDateParts(d);
  if (dateFormat === 'YYYY-MM-DD') {
    return `${year}-${month}-${day}`;
  }
  if (dateFormat === 'DD/MM/YYYY') {
    return `${day}/${month}/${year}`;
  }
  return `${day}-${month}-${year}`;
}

export function formatDateTime(value: string | Date, dateFormat = 'DD-MM-YYYY'): string {
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '—';

  const datePart = formatDate(d, dateFormat);
  const timePart = d.toLocaleTimeString('en-PK', {
    timeZone: PK_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  return `${datePart} · ${timePart}`;
}

export function getStockStatus(
  quantity: number,
  minStockLevel: number
): 'in_stock' | 'low_stock' | 'out_of_stock' {
  if (quantity <= 0) return 'out_of_stock';
  if (quantity <= minStockLevel) return 'low_stock';
  return 'in_stock';
}

export function toDateInputValue(date: Date = new Date()): string {
  const { day, month, year } = getKarachiDateParts(date);
  return `${year}-${month}-${day}`;
}
