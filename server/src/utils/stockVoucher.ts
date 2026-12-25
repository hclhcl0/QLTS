/**
 * Helpers for normalizing, parsing attachments, converting currency words,
 * and formatting asset stock receipt (C30-HD) and issue (C31-HD) vouchers.
 */
export interface VoucherAttachmentItem {
  url: string;
  name: string;
  mimeType?: string;
  size?: number;
  uploadedAt?: string;
}

export interface StockVoucherRecord {
  receiptVoucherCode?: string | null;
  receiptDate?: Date | string | null;
  supplierName?: string | null;
  delivererName?: string | null;
  delivererUnit?: string | null;
  receiptBasis?: string | null;
  receiptWarehouse?: string | null;
  receiptWarehouseLocation?: string | null;
  receiptDocQty?: number | null;
  receiptAttachedDocs?: string | null;
  receiptAttachments?: string | null;
  issueVoucherCode?: string | null;
  issueDate?: Date | string | null;
  warehouseKeeper?: string | null;
  receiverName?: string | null;
  receiverUnit?: string | null;
  issueReason?: string | null;
  issueWarehouse?: string | null;
  issueWarehouseLocation?: string | null;
  issueDocQty?: number | null;
  issueAttachedDocs?: string | null;
  issueAttachments?: string | null;
  unitOfMeasure?: string | null;
  voucherCreatorName?: string | null;
  chiefAccountantName?: string | null;
  directorName?: string | null;
  isNewAsset?: boolean | null;
  warehouseStatus?: string | null;
  receiptConfirmedAt?: Date | string | null;
  receiptConfirmedBy?: string | null;
  issueConfirmedAt?: Date | string | null;
  issueConfirmedBy?: string | null;
}

/** Normalizes optional text inputs to trimmed string or null. */
export function normalizeVoucherText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = String(value).trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Parses optional positive/non-negative integer input safely. */
export function parseOptionalVoucherInt(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = parseInt(String(value), 10);
  return Number.isFinite(n) && n >= 0 ? n : null;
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

/** Parses uploaded voucher attachment JSON or array while enforcing safe /uploads/ paths. */
export function parseVoucherAttachments(raw: unknown): VoucherAttachmentItem[] {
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

  const clean: VoucherAttachmentItem[] = [];
  for (const item of arr) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const url = typeof obj.url === 'string' ? obj.url.trim() : '';
    if (!url.startsWith('/uploads/')) continue;
    const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : url.split('/').pop() || 'chung-tu';
    clean.push({
      url,
      name,
      ...(typeof obj.mimeType === 'string' && obj.mimeType.trim() ? { mimeType: obj.mimeType.trim() } : {}),
      ...(typeof obj.size === 'number' && Number.isFinite(obj.size) ? { size: obj.size } : {}),
      ...(typeof obj.uploadedAt === 'string' && obj.uploadedAt.trim() ? { uploadedAt: obj.uploadedAt.trim() } : {}),
    });
  }
  return clean;
}

/** Serializes voucher attachments to JSON string or null when empty. */
export function serializeVoucherAttachments(raw: unknown): string | null {
  const items = parseVoucherAttachments(raw);
  return items.length > 0 ? JSON.stringify(items) : null;
}

/** Formats stock receipt & issue voucher metadata into a single concise line for Excel export and search. */
export function formatStockVoucherSummary(asset: StockVoucherRecord): string {
  const parts: string[] = [];

  const pnkParts = [
    asset.receiptVoucherCode ? `PNK: ${asset.receiptVoucherCode}` : '',
    formatVoucherDateVi(asset.receiptDate),
    asset.delivererName ? `Giao: ${asset.delivererName}` : '',
    asset.supplierName ? `NCC: ${asset.supplierName}` : '',
    asset.receiptWarehouse ? `Kho: ${asset.receiptWarehouse}` : '',
    asset.receiptConfirmedAt ? `[Đã nhập kho CT ${formatVoucherDateVi(asset.receiptConfirmedAt)}]` : '',
  ].filter(Boolean);
  if (pnkParts.length > 0) parts.push(pnkParts.join(' · '));

  const pxkParts = [
    asset.issueVoucherCode ? `PXK: ${asset.issueVoucherCode}` : '',
    formatVoucherDateVi(asset.issueDate),
    asset.receiverName ? `Nhận: ${asset.receiverName}` : '',
    asset.receiverUnit ? `ĐV: ${asset.receiverUnit}` : '',
    asset.issueWarehouse ? `Kho: ${asset.issueWarehouse}` : '',
    asset.issueConfirmedAt ? `[Đã xuất kho CT ${formatVoucherDateVi(asset.issueConfirmedAt)}]` : '',
  ].filter(Boolean);
  if (pxkParts.length > 0) parts.push(pxkParts.join(' · '));

  if (!asset.receiptConfirmedAt && !asset.issueConfirmedAt && (asset.receiptVoucherCode || asset.issueVoucherCode || asset.isNewAsset)) {
    parts.push('Chờ ký giấy C30/C31');
  }

  if (asset.warehouseKeeper) {
    parts.push(`Thủ kho: ${asset.warehouseKeeper}`);
  }

  return parts.join(' | ');
}

const VI_DIGITS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
const VI_SCALES = ['', 'nghìn', 'triệu', 'tỷ', 'nghìn tỷ'];

function readThreeDigits(num: number, fullPrefix: boolean): string {
  const hundreds = Math.floor(num / 100);
  const tens = Math.floor((num % 100) / 10);
  const units = num % 10;
  const parts: string[] = [];

  if (hundreds > 0 || fullPrefix) {
    parts.push(`${VI_DIGITS[hundreds]} trăm`);
  }
  if (tens > 1) {
    parts.push(`${VI_DIGITS[tens]} mươi`);
    if (units === 1) parts.push('mốt');
    else if (units === 4) parts.push('tư');
    else if (units === 5) parts.push('lăm');
    else if (units > 0) parts.push(VI_DIGITS[units]);
  } else if (tens === 1) {
    parts.push('mười');
    if (units === 5) parts.push('lăm');
    else if (units > 0) parts.push(VI_DIGITS[units]);
  } else if (units > 0) {
    if (hundreds > 0 || fullPrefix) parts.push('lẻ');
    parts.push(VI_DIGITS[units]);
  }

  return parts.join(' ').trim();
}

/** Converts non-negative integer VND amounts to capitalized Vietnamese currency words for C30-HD / C31-HD. */
export function numberToVietnameseWords(amount?: number | null): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return '';
  const rounded = Math.round(amount);
  if (rounded <= 0) return 'Không đồng./.';

  const groups: number[] = [];
  let n = rounded;
  while (n > 0) {
    groups.push(n % 1000);
    n = Math.floor(n / 1000);
  }

  const parts: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const val = groups[i];
    if (val === 0) continue;
    const isMostSignificant = i === groups.length - 1;
    const blockText = readThreeDigits(val, !isMostSignificant);
    const scale = VI_SCALES[i] || '';
    parts.push(scale ? `${blockText} ${scale}` : blockText);
  }

  const sentence = `${parts.join(' ').replace(/\s+/g, ' ').trim()} đồng./.`;
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}
