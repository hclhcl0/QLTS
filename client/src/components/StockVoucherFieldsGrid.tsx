import React from 'react';
import { StockVoucherFormValues } from '../utils/stockVoucher';

interface StockVoucherFieldsGridProps {
  values: StockVoucherFormValues;
  onChange: (next: StockVoucherFormValues) => void;
  compact?: boolean;
}

/**
 * Shared input grid for recording stock receipt (PNK) and stock issue (PXK) info on an Asset.
 */
export default function StockVoucherFieldsGrid({
  values,
  onChange,
  compact = false,
}: StockVoucherFieldsGridProps) {
  const update = (key: keyof StockVoucherFormValues, value: string) => {
    onChange({ ...values, [key]: value });
  };

  const inputClass = compact
    ? 'w-full border border-slate-300 rounded-lg bg-white px-2.5 py-1.5 text-xs focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500'
    : 'w-full border border-slate-300 rounded-xl bg-white px-3 py-1.5 text-xs focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500';

  const labelClass = 'block text-[11px] font-semibold text-slate-700 mb-1';

  return (
    <div className="space-y-3">
      {/* Phiếu nhập kho */}
      <div className="rounded-xl border border-emerald-200/80 bg-white/90 p-3 space-y-2.5">
        <div className="text-[11px] font-bold uppercase tracking-wide text-emerald-800">
          Phiếu nhập kho (PNK)
        </div>
        <div className={compact ? 'grid grid-cols-1 sm:grid-cols-2 gap-2.5' : 'grid grid-cols-1 sm:grid-cols-3 gap-3'}>
          <div>
            <label className={labelClass}>Số phiếu nhập kho</label>
            <input
              type="text"
              placeholder="VD: PNK-2026-001"
              value={values.receiptVoucherCode}
              onChange={(e) => update('receiptVoucherCode', e.target.value)}
              className={`${inputClass} font-mono`}
            />
          </div>
          <div>
            <label className={labelClass}>Ngày nhập kho</label>
            <input
              type="date"
              value={values.receiptDate}
              onChange={(e) => update('receiptDate', e.target.value)}
              className={inputClass}
            />
          </div>
          <div className={compact ? 'sm:col-span-2' : ''}>
            <label className={labelClass}>Nhà cung cấp / Đơn vị giao</label>
            <input
              type="text"
              placeholder="VD: Công ty TNHH Thiết bị Y tế ABC..."
              value={values.supplierName}
              onChange={(e) => update('supplierName', e.target.value)}
              className={inputClass}
            />
          </div>
        </div>
      </div>

      {/* Phiếu xuất kho */}
      <div className="rounded-xl border border-cyan-200/80 bg-white/90 p-3 space-y-2.5">
        <div className="text-[11px] font-bold uppercase tracking-wide text-cyan-800">
          Phiếu xuất kho / Bàn giao sử dụng (PXK)
        </div>
        <div className={compact ? 'grid grid-cols-1 sm:grid-cols-2 gap-2.5' : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3'}>
          <div>
            <label className={labelClass}>Số phiếu xuất kho</label>
            <input
              type="text"
              placeholder="VD: PXK-2026-001"
              value={values.issueVoucherCode}
              onChange={(e) => update('issueVoucherCode', e.target.value)}
              className={`${inputClass} font-mono`}
            />
          </div>
          <div>
            <label className={labelClass}>Ngày xuất kho</label>
            <input
              type="date"
              value={values.issueDate}
              onChange={(e) => update('issueDate', e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Người nhận bàn giao</label>
            <input
              type="text"
              placeholder="Họ tên cán bộ nhận tại khoa..."
              value={values.receiverName}
              onChange={(e) => update('receiverName', e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Thủ kho / Người lập phiếu</label>
            <input
              type="text"
              placeholder="Họ tên thủ kho..."
              value={values.warehouseKeeper}
              onChange={(e) => update('warehouseKeeper', e.target.value)}
              className={inputClass}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
