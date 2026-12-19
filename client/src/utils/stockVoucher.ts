/**
 * Shared client utilities for stock receipt (PNK) and issue (PXK) fields recorded directly on an Asset.
 */
export interface StockVoucherFormValues {
  receiptVoucherCode: string;
  receiptDate: string;
  supplierName: string;
  issueVoucherCode: string;
  issueDate: string;
  warehouseKeeper: string;
  receiverName: string;
}

export interface StockVoucherLike {
  receiptVoucherCode?: string | null;
  receiptDate?: string | null;
  supplierName?: string | null;
  issueVoucherCode?: string | null;
  issueDate?: string | null;
  warehouseKeeper?: string | null;
  receiverName?: string | null;
}

export const EMPTY_STOCK_VOUCHER: StockVoucherFormValues = {
  receiptVoucherCode: '',
  receiptDate: '',
  supplierName: '',
  issueVoucherCode: '',
  issueDate: '',
  warehouseKeeper: '',
  receiverName: '',
};

/** Converts an ISO timestamp / date string into YYYY-MM-DD for HTML date inputs. */
export function toDateInputValue(value?: string | null): string {
  if (!value) return '';
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toISOString().slice(0, 10);
}

/** Extracts normalized form values from an Asset record. */
export function extractStockVoucherValues(asset?: StockVoucherLike | null): StockVoucherFormValues {
  if (!asset) return { ...EMPTY_STOCK_VOUCHER };
  return {
    receiptVoucherCode: asset.receiptVoucherCode || '',
    receiptDate: toDateInputValue(asset.receiptDate),
    supplierName: asset.supplierName || '',
    issueVoucherCode: asset.issueVoucherCode || '',
    issueDate: toDateInputValue(asset.issueDate),
    warehouseKeeper: asset.warehouseKeeper || '',
    receiverName: asset.receiverName || '',
  };
}

/** Returns true if any stock receipt or issue field has a non-empty value. */
export function hasStockVoucherInfo(asset?: StockVoucherLike | null): boolean {
  if (!asset) return false;
  return Boolean(
    asset.receiptVoucherCode?.trim() ||
      asset.receiptDate?.trim() ||
      asset.supplierName?.trim() ||
      asset.issueVoucherCode?.trim() ||
      asset.issueDate?.trim() ||
      asset.warehouseKeeper?.trim() ||
      asset.receiverName?.trim()
  );
}

/** Returns true if receipt voucher info is present. */
export function hasReceiptVoucher(asset?: StockVoucherLike | null): boolean {
  return Boolean(asset?.receiptVoucherCode?.trim() || asset?.receiptDate?.trim() || asset?.supplierName?.trim());
}

/** Returns true if issue voucher info is present. */
export function hasIssueVoucher(asset?: StockVoucherLike | null): boolean {
  return Boolean(asset?.issueVoucherCode?.trim() || asset?.issueDate?.trim() || asset?.receiverName?.trim());
}

/** Formats ISO/date string to dd/mm/yyyy in Vietnamese locale. */
export function formatVoucherDateVi(value?: string | null): string {
  if (!value) return '';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleDateString('vi-VN');
}

/** Formats stock receipt and issue info into a concise one-line searchable summary. */
export function formatStockVoucherSummary(asset?: StockVoucherLike | null): string {
  if (!asset) return '';
  const parts: string[] = [];

  const pnk = [
    asset.receiptVoucherCode ? `PNK: ${asset.receiptVoucherCode}` : '',
    formatVoucherDateVi(asset.receiptDate),
    asset.supplierName ? `NCC: ${asset.supplierName}` : '',
  ].filter(Boolean);
  if (pnk.length > 0) parts.push(pnk.join(' · '));

  const pxk = [
    asset.issueVoucherCode ? `PXK: ${asset.issueVoucherCode}` : '',
    formatVoucherDateVi(asset.issueDate),
    asset.receiverName ? `Nhận: ${asset.receiverName}` : '',
  ].filter(Boolean);
  if (pxk.length > 0) parts.push(pxk.join(' · '));

  if (asset.warehouseKeeper) {
    parts.push(`Thủ kho: ${asset.warehouseKeeper}`);
  }

  return parts.join(' | ');
}

/** Converts form values into API payload fields (null for empty fields so clearing persists cleanly). */
export function serializeStockVoucherPayload(values: StockVoucherFormValues) {
  return {
    receiptVoucherCode: values.receiptVoucherCode.trim() || null,
    receiptDate: values.receiptDate.trim() || null,
    supplierName: values.supplierName.trim() || null,
    issueVoucherCode: values.issueVoucherCode.trim() || null,
    issueDate: values.issueDate.trim() || null,
    warehouseKeeper: values.warehouseKeeper.trim() || null,
    receiverName: values.receiverName.trim() || null,
  };
}
