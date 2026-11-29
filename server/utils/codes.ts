export function formatDateStamp(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year')?.value ?? String(date.getFullYear());
  const m = parts.find((p) => p.type === 'month')?.value ?? String(date.getMonth() + 1).padStart(2, '0');
  const d = parts.find((p) => p.type === 'day')?.value ?? String(date.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

export function generateRandomSuffix(length = 4): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let result = '';
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

export function generateSkuPrefix(categoryName: string): string {
  const clean = categoryName.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const prefix = (clean.slice(0, 3) || 'GEN').padEnd(3, 'X');
  return `SP-${prefix}-${generateRandomSuffix(4)}`;
}

export function generatePurchaseCode(date: Date = new Date()): string {
  return `PO-${formatDateStamp(date)}-${generateRandomSuffix(4)}`;
}

export function generateInvoiceCode(date: Date = new Date()): string {
  return `INV-${formatDateStamp(date)}-${generateRandomSuffix(4)}`;
}

export function generateOrderNumber(date: Date = new Date()): string {
  return `ORD-${formatDateStamp(date)}-${generateRandomSuffix(4)}`;
}

