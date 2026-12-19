/**
 * Helpers for normalizing and formatting asset stock receipt (PNK) and issue (PXK) voucher fields.
 */
export interface StockVoucherRecord {
  receiptVoucherCode?: string | null;
  receiptDate?: Date | string | null;
  supplierName?: string | null;
  issueVoucherCode?: string | null;
  issueDate?: Date | string | null;
  warehouseKeeper?: string | null;
  receiverName?: string | null;
}

/** Normalizes optional text inputs to trimmed string or null. */
export function normalizeVoucherText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = String(value).trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Parses optional date string / Date into a valid Date or null. */
export function parseVoucherDate(value: unknown): Date | null {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  const raw = String(value).trim();
  if (!raw) return null;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** Formats a voucher date into dd/mm/yyyy (vi-VN) or empty string. */
export function formatVoucherDateVi(value?: Date | string | null): string {
  const parsed = parseVoucherDate(value);
  if (!parsed) return '';
  return parsed.toLocaleDateString('vi-VN');
}

/** Formats stock receipt & issue voucher metadata into a single concise line for Excel export and search. */
export function formatStockVoucherSummary(asset: StockVoucherRecord): string {
  const parts: string[] = [];

  const pnkParts = [
    asset.receiptVoucherCode ? `PNK: ${asset.receiptVoucherCode}` : '',
    formatVoucherDateVi(asset.receiptDate),
    asset.supplierName ? `NCC: ${asset.supplierName}` : '',
  ].filter(Boolean);
  if (pnkParts.length > 0) parts.push(pnkParts.join(' · '));

  const pxkParts = [
    asset.issueVoucherCode ? `PXK: ${asset.issueVoucherCode}` : '',
    formatVoucherDateVi(asset.issueDate),
    asset.receiverName ? `Nhận: ${asset.receiverName}` : '',
  ].filter(Boolean);
  if (pxkParts.length > 0) parts.push(pxkParts.join(' · '));

  if (asset.warehouseKeeper) {
    parts.push(`Thủ kho: ${asset.warehouseKeeper}`);
  }

  return parts.join(' | ');
}
