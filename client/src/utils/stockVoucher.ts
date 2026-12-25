/**
 * Shared client utilities for stock receipt (Mẫu C30-HD) & issue (Mẫu C31-HD) fields
 * and scanned/PDF paper voucher attachments on an Asset.
 */
export interface VoucherAttachmentItem {
  url: string;
  name: string;
  mimeType?: string;
  size?: number;
  uploadedAt?: string;
}

export interface StockVoucherFormValues {
  receiptVoucherCode: string;
  receiptDate: string;
  supplierName: string;
  delivererName: string;
  delivererUnit: string;
  receiptBasis: string;
  receiptWarehouse: string;
  receiptWarehouseLocation: string;
  receiptDocQty: string;
  receiptAttachedDocs: string;
  receiptAttachments: VoucherAttachmentItem[];
  issueVoucherCode: string;
  issueDate: string;
  warehouseKeeper: string;
  receiverName: string;
  receiverUnit: string;
  issueReason: string;
  issueWarehouse: string;
  issueWarehouseLocation: string;
  issueDocQty: string;
  issueAttachedDocs: string;
  issueAttachments: VoucherAttachmentItem[];
  unitOfMeasure: string;
  voucherCreatorName: string;
  chiefAccountantName: string;
  directorName: string;
  isNewAsset: boolean;
}

export interface StockVoucherLike {
  receiptVoucherCode?: string | null;
  receiptDate?: string | null;
  supplierName?: string | null;
  delivererName?: string | null;
  delivererUnit?: string | null;
  receiptBasis?: string | null;
  receiptWarehouse?: string | null;
  receiptWarehouseLocation?: string | null;
  receiptDocQty?: number | string | null;
  receiptAttachedDocs?: string | null;
  receiptAttachments?: string | VoucherAttachmentItem[] | null;
  issueVoucherCode?: string | null;
  issueDate?: string | null;
  warehouseKeeper?: string | null;
  receiverName?: string | null;
  receiverUnit?: string | null;
  issueReason?: string | null;
  issueWarehouse?: string | null;
  issueWarehouseLocation?: string | null;
  issueDocQty?: number | string | null;
  issueAttachedDocs?: string | null;
  issueAttachments?: string | VoucherAttachmentItem[] | null;
  unitOfMeasure?: string | null;
  voucherCreatorName?: string | null;
  chiefAccountantName?: string | null;
  directorName?: string | null;
  isNewAsset?: boolean | null;
  warehouseStatus?: string | null;
  receiptConfirmedAt?: string | null;
  receiptConfirmedBy?: string | null;
  issueConfirmedAt?: string | null;
  issueConfirmedBy?: string | null;
}

export const DEFAULT_WAREHOUSE_LOCATION = '118 Lê Đình Lý, Thanh Khê, Đà Nẵng';

export const EMPTY_STOCK_VOUCHER: StockVoucherFormValues = {
  receiptVoucherCode: '',
  receiptDate: '',
  supplierName: '',
  delivererName: '',
  delivererUnit: '',
  receiptBasis: '',
  receiptWarehouse: '',
  receiptWarehouseLocation: DEFAULT_WAREHOUSE_LOCATION,
  receiptDocQty: '',
  receiptAttachedDocs: '',
  receiptAttachments: [],
  issueVoucherCode: '',
  issueDate: '',
  warehouseKeeper: 'Phan Thanh Hoàn',
  receiverName: '',
  receiverUnit: '',
  issueReason: '',
  issueWarehouse: '',
  issueWarehouseLocation: DEFAULT_WAREHOUSE_LOCATION,
  issueDocQty: '',
  issueAttachedDocs: '',
  issueAttachments: [],
  unitOfMeasure: 'Cái',
  voucherCreatorName: '',
  chiefAccountantName: 'Hồ Phú Quảng',
  directorName: 'Nguyễn Đại Vĩnh',
  isNewAsset: false,
};

/** Parses uploaded attachment list from JSON string or array. */
export function parseVoucherAttachments(raw?: string | VoucherAttachmentItem[] | null): VoucherAttachmentItem[] {
  if (!raw) return [];
  let arr: unknown = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    try {
      arr = JSON.parse(trimmed);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(arr)) return [];
  return arr.filter((item): item is VoucherAttachmentItem => {
    return Boolean(item && typeof item === 'object' && typeof (item as VoucherAttachmentItem).url === 'string');
  });
}

/** Checks whether a voucher attachment is a PDF file. */
export function isPdfAttachment(item: VoucherAttachmentItem): boolean {
  return (
    item.mimeType === 'application/pdf' ||
    item.url.toLowerCase().endsWith('.pdf') ||
    item.name.toLowerCase().endsWith('.pdf')
  );
}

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
export function extractStockVoucherValues(
  asset?: StockVoucherLike | null,
  defaults?: { isCreate?: boolean; creatorName?: string }
): StockVoucherFormValues {
  if (!asset) {
    return {
      ...EMPTY_STOCK_VOUCHER,
      voucherCreatorName: defaults?.creatorName || '',
      isNewAsset: Boolean(defaults?.isCreate),
    };
  }
  return {
    receiptVoucherCode: asset.receiptVoucherCode || '',
    receiptDate: toDateInputValue(asset.receiptDate),
    supplierName: asset.supplierName || '',
    delivererName: asset.delivererName || '',
    delivererUnit: asset.delivererUnit || '',
    receiptBasis: asset.receiptBasis || '',
    receiptWarehouse: asset.receiptWarehouse || '',
    receiptWarehouseLocation: asset.receiptWarehouseLocation || DEFAULT_WAREHOUSE_LOCATION,
    receiptDocQty: asset.receiptDocQty !== null && asset.receiptDocQty !== undefined ? String(asset.receiptDocQty) : '',
    receiptAttachedDocs: asset.receiptAttachedDocs || '',
    receiptAttachments: parseVoucherAttachments(asset.receiptAttachments),
    issueVoucherCode: asset.issueVoucherCode || '',
    issueDate: toDateInputValue(asset.issueDate),
    warehouseKeeper: asset.warehouseKeeper || 'Phan Thanh Hoàn',
    receiverName: asset.receiverName || '',
    receiverUnit: asset.receiverUnit || '',
    issueReason: asset.issueReason || '',
    issueWarehouse: asset.issueWarehouse || '',
    issueWarehouseLocation: asset.issueWarehouseLocation || DEFAULT_WAREHOUSE_LOCATION,
    issueDocQty: asset.issueDocQty !== null && asset.issueDocQty !== undefined ? String(asset.issueDocQty) : '',
    issueAttachedDocs: asset.issueAttachedDocs || '',
    issueAttachments: parseVoucherAttachments(asset.issueAttachments),
    unitOfMeasure: asset.unitOfMeasure || 'Cái',
    voucherCreatorName: asset.voucherCreatorName || defaults?.creatorName || '',
    chiefAccountantName: asset.chiefAccountantName || 'Hồ Phú Quảng',
    directorName: asset.directorName || 'Nguyễn Đại Vĩnh',
    isNewAsset: Boolean(asset.isNewAsset),
  };
}

/** Returns true if receipt voucher info or file exists. */
export function hasReceiptVoucher(asset?: StockVoucherLike | null): boolean {
  if (!asset) return false;
  return Boolean(
    asset.receiptVoucherCode?.trim() ||
      asset.receiptDate?.trim() ||
      asset.supplierName?.trim() ||
      asset.delivererName?.trim() ||
      asset.receiptBasis?.trim() ||
      asset.receiptWarehouse?.trim() ||
      parseVoucherAttachments(asset.receiptAttachments).length > 0
  );
}

/** Returns true if issue voucher info or file exists. */
export function hasIssueVoucher(asset?: StockVoucherLike | null): boolean {
  if (!asset) return false;
  return Boolean(
    asset.issueVoucherCode?.trim() ||
      asset.issueDate?.trim() ||
      asset.receiverName?.trim() ||
      asset.receiverUnit?.trim() ||
      asset.issueReason?.trim() ||
      asset.issueWarehouse?.trim() ||
      parseVoucherAttachments(asset.issueAttachments).length > 0
  );
}

/** Returns true if any stock receipt or issue info or attachment has a non-empty value. */
export function hasStockVoucherInfo(asset?: StockVoucherLike | null): boolean {
  return hasReceiptVoucher(asset) || hasIssueVoucher(asset);
}

/** Formats ISO/date string to dd/mm/yyyy in Vietnamese locale. */
export function formatVoucherDateVi(value?: string | null): string {
  if (!value) return '';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleDateString('vi-VN');
}

/** Returns uniform status label & styling for paper-signing + official import/issue workflow. */
export function getWarehouseStepMeta(asset?: StockVoucherLike | null): {
  label: string;
  shortLabel: string;
  tone: 'amber' | 'emerald' | 'cyan';
  isImported: boolean;
  isIssued: boolean;
} {
  const isImported = Boolean(asset?.receiptConfirmedAt);
  const isIssued = Boolean(asset?.issueConfirmedAt);

  if (isIssued) {
    return {
      label: 'Đã xuất kho chính thức (đã ký C30 & C31)',
      shortLabel: 'Đã xuất kho chính thức',
      tone: 'cyan',
      isImported: true,
      isIssued: true,
    };
  }
  if (isImported) {
    return {
      label: 'Đã nhập kho chính thức (đã ký C30-HD)',
      shortLabel: 'Đã nhập kho chính thức',
      tone: 'emerald',
      isImported: true,
      isIssued: false,
    };
  }
  return {
    label: 'Chờ ký giấy C30/C31 (chưa nhập kho chính thức)',
    shortLabel: 'Chờ ký giấy C30/C31',
    tone: 'amber',
    isImported: false,
    isIssued: false,
  };
}

/** Formats stock receipt and issue info into a concise one-line searchable summary. */
export function formatStockVoucherSummary(asset?: StockVoucherLike | null): string {
  if (!asset) return '';
  const parts: string[] = [];

  const pnk = [
    asset.receiptVoucherCode ? `PNK: ${asset.receiptVoucherCode}` : '',
    formatVoucherDateVi(asset.receiptDate),
    asset.delivererName ? `Giao: ${asset.delivererName}` : '',
    asset.supplierName ? `NCC: ${asset.supplierName}` : '',
    asset.receiptConfirmedAt ? `Đã nhập kho CT (${formatVoucherDateVi(asset.receiptConfirmedAt)})` : '',
  ].filter(Boolean);
  if (pnk.length > 0) parts.push(pnk.join(' · '));

  const pxk = [
    asset.issueVoucherCode ? `PXK: ${asset.issueVoucherCode}` : '',
    formatVoucherDateVi(asset.issueDate),
    asset.receiverName ? `Nhận: ${asset.receiverName}` : '',
    asset.receiverUnit ? `ĐV: ${asset.receiverUnit}` : '',
    asset.issueConfirmedAt ? `Đã xuất kho CT (${formatVoucherDateVi(asset.issueConfirmedAt)})` : '',
  ].filter(Boolean);
  if (pxk.length > 0) parts.push(pxk.join(' · '));

  if (!asset.receiptConfirmedAt && !asset.issueConfirmedAt && hasStockVoucherInfo(asset)) {
    parts.push('Chờ ký giấy');
  }

  if (asset.warehouseKeeper) {
    parts.push(`Thủ kho: ${asset.warehouseKeeper}`);
  }

  return parts.join(' | ');
}

/** Converts form values into API payload fields (without attachment scan uploads). */
export function serializeStockVoucherPayload(values: StockVoucherFormValues) {
  const hasAny = hasStockVoucherInfo(values);
  return {
    receiptVoucherCode: values.receiptVoucherCode.trim() || null,
    receiptDate: values.receiptDate.trim() || null,
    supplierName: values.supplierName.trim() || null,
    delivererName: values.delivererName.trim() || null,
    delivererUnit: values.delivererUnit.trim() || null,
    receiptBasis: values.receiptBasis.trim() || null,
    receiptWarehouse: values.receiptWarehouse.trim() || null,
    receiptWarehouseLocation: values.receiptWarehouseLocation.trim() || null,
    receiptDocQty: values.receiptDocQty.trim() ? parseInt(values.receiptDocQty.trim(), 10) : null,
    receiptAttachedDocs: values.receiptAttachedDocs.trim() || null,
    issueVoucherCode: values.issueVoucherCode.trim() || null,
    issueDate: values.issueDate.trim() || null,
    warehouseKeeper: values.warehouseKeeper.trim() || null,
    receiverName: values.receiverName.trim() || null,
    receiverUnit: values.receiverUnit.trim() || null,
    issueReason: values.issueReason.trim() || null,
    issueWarehouse: values.issueWarehouse.trim() || null,
    issueWarehouseLocation: values.issueWarehouseLocation.trim() || null,
    issueDocQty: values.issueDocQty.trim() ? parseInt(values.issueDocQty.trim(), 10) : null,
    issueAttachedDocs: values.issueAttachedDocs.trim() || null,
    unitOfMeasure: values.unitOfMeasure.trim() || 'Cái',
    voucherCreatorName: values.voucherCreatorName.trim() || null,
    chiefAccountantName: values.chiefAccountantName.trim() || null,
    directorName: values.directorName.trim() || null,
    isNewAsset: values.isNewAsset || hasAny,
  };
}
