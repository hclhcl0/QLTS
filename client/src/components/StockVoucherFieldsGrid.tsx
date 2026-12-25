import React, { useState } from 'react';
import { ChevronDown, ChevronRight, ClipboardList, Link2, Sparkles } from 'lucide-react';
import { DEFAULT_WAREHOUSE_LOCATION, StockVoucherFormValues } from '../utils/stockVoucher';

interface StockVoucherFieldsGridProps {
  values: StockVoucherFormValues;
  onChange: (next: StockVoucherFormValues) => void;
  compact?: boolean;
  departmentName?: string;
  /** When embedded inside AssetForm, common unit/new-asset fields live in the main asset form instead of duplicating here. */
  unifiedAssetForm?: boolean;
  linkedSummary?: {
    qty: string;
    price: string;
    departmentName?: string;
    assignee?: string;
  };
}

/**
 * Shared input grid covering official Mẫu C30-HD (Phiếu nhập kho) and Mẫu C31-HD (Phiếu xuất kho)
 * for paper printing, handwritten signing, and post-signature official warehouse confirmation.
 */
export default function StockVoucherFieldsGrid({
  values,
  onChange,
  compact = false,
  departmentName,
  unifiedAssetForm = false,
  linkedSummary,
}: StockVoucherFieldsGridProps) {
  const [showSignatories, setShowSignatories] = useState(
    Boolean(values.voucherCreatorName || values.chiefAccountantName || values.directorName)
  );

  const updateField = <K extends keyof StockVoucherFormValues>(
    key: K,
    value: StockVoucherFormValues[K]
  ) => {
    onChange({ ...values, [key]: value });
  };

  const applyDepartmentToIssue = () => {
    if (!departmentName) return;
    onChange({
      ...values,
      receiverUnit: departmentName,
      issueReason:
        values.issueReason.trim() ||
        `Theo đề nghị của ${departmentName} để phục vụ công tác chuyên môn.`,
    });
  };

  const inputClass = compact
    ? 'w-full border border-slate-300 rounded-lg bg-white px-2.5 py-1.5 text-xs focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500'
    : 'w-full border border-slate-300 rounded-xl bg-white px-3 py-1.5 text-xs focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500';

  const labelClass = 'block text-[11px] font-semibold text-slate-700 mb-1';

  const qtyNum = Math.max(1, parseInt(linkedSummary?.qty || '1', 10) || 1);
  const priceNum = parseFloat(linkedSummary?.price || '0') || 0;
  const totalVnd = priceNum > 0 ? priceNum * qtyNum : 0;

  return (
    <div className="space-y-3">
      {/* Workflow Guide Banner */}
      <div className="rounded-xl border border-amber-200/90 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-900 flex items-start gap-2">
        <ClipboardList className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <div>
          <strong>Quy trình ký giấy &amp; nhập kho:</strong>{' '}
          <span>① Nhập thông tin trên phần mềm &rarr; ② Xuất mẫu C30-HD / C31-HD Excel để in ký giấy đầy đủ &rarr; ③ Bấm nút <strong>&quot;Nhập kho chính thức&quot;</strong> / <strong>&quot;Xuất kho chính thức&quot;</strong> (không cần tải file scan).</span>
        </div>
      </div>

      {/* Common metadata strip */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {unifiedAssetForm ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600">
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-800">
                <Link2 className="w-3.5 h-3.5" />
                Tự đồng bộ từ hồ sơ tài sản:
              </span>
              <span>
                ĐVT: <strong>{values.unitOfMeasure || 'Cái'}</strong>
              </span>
              <span>
                SL: <strong>{qtyNum}</strong>
              </span>
              {priceNum > 0 && (
                <span>
                  Thành tiền: <strong className="text-blue-700">{totalVnd.toLocaleString('vi-VN')} đ</strong>
                </span>
              )}
              {linkedSummary?.departmentName && (
                <span>
                  Khoa: <strong>{linkedSummary.departmentName}</strong>
                </span>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <div className="w-28">
                <label className={labelClass}>Đơn vị tính (D)</label>
                <input
                  type="text"
                  placeholder="Cái"
                  value={values.unitOfMeasure}
                  onChange={(e) => updateField('unitOfMeasure', e.target.value)}
                  className={inputClass}
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 pt-4 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={values.isNewAsset}
                  onChange={(e) => updateField('isNewAsset', e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                Theo dõi trong Báo cáo Tài sản mới
              </label>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowSignatories((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
          >
            {showSignatories ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            Chữ ký chứng từ (Mẫu C30/C31)
          </button>
        </div>

        {showSignatories && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2 border-t border-slate-200/80">
            <div>
              <label className={labelClass}>Người lập phiếu</label>
              <input
                type="text"
                placeholder="VD: Hồ Công Lượng"
                value={values.voucherCreatorName}
                onChange={(e) => updateField('voucherCreatorName', e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Thủ kho</label>
              <input
                type="text"
                placeholder="VD: Phan Thanh Hoàn"
                value={values.warehouseKeeper}
                onChange={(e) => updateField('warehouseKeeper', e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Kế toán trưởng</label>
              <input
                type="text"
                placeholder="VD: Hồ Phú Quảng"
                value={values.chiefAccountantName}
                onChange={(e) => updateField('chiefAccountantName', e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Thủ trưởng đơn vị</label>
              <input
                type="text"
                placeholder="VD: Nguyễn Đại Vĩnh"
                value={values.directorName}
                onChange={(e) => updateField('directorName', e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
        )}
      </div>

      {/* Phiếu nhập kho (Mẫu số C30 - HD) */}
      <div className="rounded-xl border border-emerald-200/90 bg-white/95 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[11px] font-bold uppercase tracking-wide text-emerald-800">
            Phiếu nhập kho (Mẫu số C30 - HD)
          </div>
          <span className="text-[10px] font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
            Thông tư 107/2017/TT-BTC
          </span>
        </div>

        <div className={compact ? 'grid grid-cols-1 sm:grid-cols-2 gap-2.5' : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3'}>
          <div>
            <label className={labelClass}>Số phiếu nhập kho</label>
            <input
              type="text"
              placeholder="VD: PNK-2026-001"
              value={values.receiptVoucherCode}
              onChange={(e) => updateField('receiptVoucherCode', e.target.value)}
              className={`${inputClass} font-mono`}
            />
          </div>
          <div>
            <label className={labelClass}>Ngày nhập kho</label>
            <input
              type="date"
              value={values.receiptDate}
              onChange={(e) => updateField('receiptDate', e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Họ tên người giao</label>
            <input
              type="text"
              placeholder="VD: Hồ Công Lượng"
              value={values.delivererName}
              onChange={(e) => updateField('delivererName', e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Địa chỉ (bộ phận giao)</label>
            <input
              type="text"
              placeholder="VD: Phòng KHNV"
              value={values.delivererUnit}
              onChange={(e) => updateField('delivererUnit', e.target.value)}
              className={inputClass}
            />
          </div>

          <div className={compact ? 'sm:col-span-2' : 'lg:col-span-2'}>
            <label className={labelClass}>Nhà cung cấp / Đơn vị bàn giao</label>
            <input
              type="text"
              placeholder="VD: Hộ kinh doanh thiết bị máy văn phòng Nguyên Khang..."
              value={values.supplierName}
              onChange={(e) => updateField('supplierName', e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Nhập tại kho</label>
            <input
              type="text"
              placeholder="VD: KHNV / Tổ CNTT"
              value={values.receiptWarehouse}
              onChange={(e) => updateField('receiptWarehouse', e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Địa điểm kho nhập</label>
            <input
              type="text"
              placeholder={DEFAULT_WAREHOUSE_LOCATION}
              value={values.receiptWarehouseLocation}
              onChange={(e) => updateField('receiptWarehouseLocation', e.target.value)}
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass}>SL theo chứng từ (Cột 1)</label>
            <input
              type="number"
              min={0}
              placeholder={unifiedAssetForm ? `Theo SL trên (${qtyNum})` : 'Mặc định = SL sổ'}
              value={values.receiptDocQty}
              onChange={(e) => updateField('receiptDocQty', e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Số chứng từ gốc kèm theo</label>
            <input
              type="text"
              placeholder="VD: 01 Hóa đơn VAT, 01 BBBG"
              value={values.receiptAttachedDocs}
              onChange={(e) => updateField('receiptAttachedDocs', e.target.value)}
              className={inputClass}
            />
          </div>
          <div className={compact ? 'sm:col-span-2' : 'lg:col-span-2'}>
            <label className={labelClass}>Theo Biên bản / Hợp đồng (Căn cứ nhập)</label>
            <input
              type="text"
              placeholder="VD: Biên bản bàn giao hàng hoá ngày ... giữa CDC Đà Nẵng và NCC..."
              value={values.receiptBasis}
              onChange={(e) => updateField('receiptBasis', e.target.value)}
              className={inputClass}
            />
          </div>
        </div>
      </div>

      {/* Phiếu xuất kho (Mẫu số C31 - HD) */}
      <div className="rounded-xl border border-cyan-200/90 bg-white/95 p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] font-bold uppercase tracking-wide text-cyan-800">
            Phiếu xuất kho / Bàn giao (Mẫu số C31 - HD)
          </div>
          {departmentName && (
            <button
              type="button"
              onClick={applyDepartmentToIssue}
              className="inline-flex items-center gap-1 rounded-md border border-cyan-300 bg-cyan-50 px-2 py-1 text-[11px] font-semibold text-cyan-800 hover:bg-cyan-100 cursor-pointer"
            >
              <Sparkles className="w-3 h-3" /> Lấy theo khoa nhận ({departmentName})
            </button>
          )}
        </div>

        <div className={compact ? 'grid grid-cols-1 sm:grid-cols-2 gap-2.5' : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3'}>
          <div>
            <label className={labelClass}>Số phiếu xuất kho</label>
            <input
              type="text"
              placeholder="VD: PXK-2026-001"
              value={values.issueVoucherCode}
              onChange={(e) => updateField('issueVoucherCode', e.target.value)}
              className={`${inputClass} font-mono`}
            />
          </div>
          <div>
            <label className={labelClass}>Ngày xuất kho</label>
            <input
              type="date"
              value={values.issueDate}
              onChange={(e) => updateField('issueDate', e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Họ tên người nhận hàng</label>
            <input
              type="text"
              placeholder={unifiedAssetForm && linkedSummary?.assignee ? linkedSummary.assignee : 'Họ tên cán bộ nhận bàn giao...'}
              value={values.receiverName}
              onChange={(e) => updateField('receiverName', e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Địa chỉ BP / Khoa phòng nhận</label>
            <input
              type="text"
              placeholder="VD: P. Kế hoạch Nghiệp vụ"
              value={values.receiverUnit}
              onChange={(e) => updateField('receiverUnit', e.target.value)}
              className={inputClass}
            />
          </div>

          <div className={compact ? 'sm:col-span-2' : 'lg:col-span-2'}>
            <label className={labelClass}>Lý do xuất kho</label>
            <input
              type="text"
              placeholder="VD: Theo đề nghị của P. KHNV để phục vụ công tác chuyên môn."
              value={values.issueReason}
              onChange={(e) => updateField('issueReason', e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Xuất tại kho</label>
            <input
              type="text"
              placeholder="VD: KHNV / Tổ CNTT"
              value={values.issueWarehouse}
              onChange={(e) => updateField('issueWarehouse', e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Địa điểm kho xuất</label>
            <input
              type="text"
              placeholder={DEFAULT_WAREHOUSE_LOCATION}
              value={values.issueWarehouseLocation}
              onChange={(e) => updateField('issueWarehouseLocation', e.target.value)}
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass}>SL theo chứng từ xuất (Cột 1)</label>
            <input
              type="number"
              min={0}
              placeholder={unifiedAssetForm ? `Theo SL trên (${qtyNum})` : 'Mặc định = SL sổ'}
              value={values.issueDocQty}
              onChange={(e) => updateField('issueDocQty', e.target.value)}
              className={inputClass}
            />
          </div>
          <div className={compact ? '' : 'lg:col-span-3'}>
            <label className={labelClass}>Số chứng từ kèm theo (PXK)</label>
            <input
              type="text"
              placeholder="VD: 01 Phiếu đề xuất cấp phát..."
              value={values.issueAttachedDocs}
              onChange={(e) => updateField('issueAttachedDocs', e.target.value)}
              className={inputClass}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
