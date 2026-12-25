/**
 * Shared constants and helpers for Repair Sources (Theo hợp đồng vs Ngoài hợp đồng)
 * and Repair Categories across Báo hỏng / Sửa chữa, Asset Detail, and Quick Drawer.
 */
export type RepairSourceKey = 'THEO_HOP_DONG' | 'NGOAI_HOP_DONG';

export const REPAIR_SOURCE_OPTIONS: ReadonlyArray<{
  value: RepairSourceKey;
  label: string;
  shortLabel: string;
  description: string;
  badgeClass: string;
}> = [
  {
    value: 'THEO_HOP_DONG',
    label: 'Theo hợp đồng ký với công ty',
    shortLabel: 'Theo hợp đồng',
    description: 'Thực hiện sửa chữa theo hợp đồng bảo trì/sửa chữa đã ký kết với công ty đối tác.',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200/80',
  },
  {
    value: 'NGOAI_HOP_DONG',
    label: 'Nguồn ngoài hợp đồng',
    shortLabel: 'Ngoài hợp đồng',
    description: 'Sửa chữa phát sinh ngoài hợp đồng (tự xử lý nội bộ hoặc thuê đơn vị ngoài).',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200/80',
  },
];

export const REPAIR_SOURCE_LABELS: Record<string, string> = {
  THEO_HOP_DONG: 'Theo hợp đồng ký với công ty',
  NGOAI_HOP_DONG: 'Ngoài hợp đồng',
};

export type RepairCategoryKey =
  | 'SUA_CHUA_PHAN_CUNG'
  | 'SUA_CHUA_PHAN_MEM'
  | 'THAY_THE_LINH_KIEN'
  | 'BAO_DUONG_KHAC_PHUC'
  | 'SUA_CHUA_LON_GUI_HANG';

export const REPAIR_CATEGORY_OPTIONS: ReadonlyArray<{
  value: RepairCategoryKey;
  label: string;
  shortLabel: string;
  badgeClass: string;
}> = [
  {
    value: 'SUA_CHUA_PHAN_CUNG',
    label: 'Sửa chữa phần cứng / Thiết bị',
    shortLabel: 'Phần cứng / TB',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200/80',
  },
  {
    value: 'SUA_CHUA_PHAN_MEM',
    label: 'Sửa chữa phần mềm / Hệ thống / Mạng',
    shortLabel: 'Phần mềm / Mạng',
    badgeClass: 'bg-violet-50 text-violet-800 border-violet-200/80',
  },
  {
    value: 'THAY_THE_LINH_KIEN',
    label: 'Thay thế linh kiện / Vật tư tiêu hao',
    shortLabel: 'Thay linh kiện',
    badgeClass: 'bg-teal-50 text-teal-800 border-teal-200/80',
  },
  {
    value: 'BAO_DUONG_KHAC_PHUC',
    label: 'Bảo dưỡng & Khắc phục sự cố tại chỗ',
    shortLabel: 'Bảo dưỡng / Tại chỗ',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200/80',
  },
  {
    value: 'SUA_CHUA_LON_GUI_HANG',
    label: 'Sửa chữa lớn / Gửi hãng - Công ty xử lý',
    shortLabel: 'Sửa chữa lớn / Hãng',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200/80',
  },
];

export const REPAIR_CATEGORY_LABELS: Record<string, string> = Object.fromEntries(
  REPAIR_CATEGORY_OPTIONS.map((o) => [o.value, o.label])
);

export function getRepairSourceMeta(source?: string | null) {
  return (
    REPAIR_SOURCE_OPTIONS.find((o) => o.value === source) ||
    REPAIR_SOURCE_OPTIONS[1]
  );
}

export function getRepairCategoryMeta(category?: string | null, issueType?: string | null) {
  if (category) {
    const found = REPAIR_CATEGORY_OPTIONS.find((o) => o.value === category);
    if (found) return found;
  }
  if (issueType === 'SOFTWARE') {
    return REPAIR_CATEGORY_OPTIONS[1];
  }
  return REPAIR_CATEGORY_OPTIONS[0];
}
