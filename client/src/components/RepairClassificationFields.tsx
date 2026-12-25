import React from 'react';
import { Building2, FileText, Tag, Wrench } from 'lucide-react';
import { REPAIR_CATEGORY_OPTIONS, REPAIR_SOURCE_OPTIONS } from '../utils/repairMeta';

export interface RepairClassificationValue {
  repairSource: string;
  contractNumber: string;
  repairCategory: string;
  repairVendor: string;
}

interface RepairClassificationFieldsProps {
  value: RepairClassificationValue;
  onChange: (next: RepairClassificationValue) => void;
  vendorLabel?: string;
  hideVendor?: boolean;
}

/**
 * Shared sub-form for selecting CDC Da Nang's 2 repair sources
 * (Theo hop dong ky voi cong ty vs Ngoai hop dong) and Repair Category.
 */
export default function RepairClassificationFields({
  value,
  onChange,
  hideVendor = false,
}: RepairClassificationFieldsProps) {
  const isContract = value.repairSource === 'THEO_HOP_DONG';

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/75 p-3 space-y-3 text-xs">
      <div>
        <label className="block text-[11px] font-bold uppercase text-slate-700 mb-1.5">
          Nguồn sửa chữa (*)
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {REPAIR_SOURCE_OPTIONS.map((opt) => {
            const active = (value.repairSource || 'NGOAI_HOP_DONG') === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onChange({ ...value, repairSource: opt.value })}
                className={`text-left px-3 py-2 rounded-md border transition cursor-pointer flex items-start gap-2 ${
                  active
                    ? opt.value === 'THEO_HOP_DONG'
                      ? 'border-indigo-500 bg-indigo-50/90 text-indigo-950 shadow-2xs'
                      : 'border-amber-500 bg-amber-50/90 text-amber-950 shadow-2xs'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {opt.value === 'THEO_HOP_DONG' ? (
                  <FileText className={`w-4 h-4 shrink-0 mt-0.5 ${active ? 'text-indigo-700' : 'text-slate-400'}`} />
                ) : (
                  <Wrench className={`w-4 h-4 shrink-0 mt-0.5 ${active ? 'text-amber-700' : 'text-slate-400'}`} />
                )}
                <div className="min-w-0">
                  <div className="font-semibold leading-snug">{opt.label}</div>
                  <div className="text-[10px] opacity-80 leading-tight mt-0.5">{opt.description}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label className="block text-[11px] font-bold uppercase text-slate-700 mb-1 flex items-center gap-1">
            <Tag className="w-3 h-3 text-slate-500" />
            <span>Phân loại sửa chữa</span>
          </label>
          <select
            value={value.repairCategory || 'SUA_CHUA_PHAN_CUNG'}
            onChange={(e) => onChange({ ...value, repairCategory: e.target.value })}
            className="w-full p-2 border border-slate-300 rounded-xl bg-white text-xs font-medium text-slate-800 outline-none focus:ring-2 focus:ring-blue-500"
          >
            {REPAIR_CATEGORY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {isContract ? (
          <div>
            <label className="block text-[11px] font-bold uppercase text-indigo-800 mb-1">
              Số hợp đồng / Phụ lục HĐ
            </label>
            <input
              type="text"
              placeholder="VD: HĐ số 18/2026/HĐBT-CDC..."
              value={value.contractNumber}
              onChange={(e) => onChange({ ...value, contractNumber: e.target.value })}
              className="w-full p-2 border border-indigo-300 rounded-xl bg-white text-xs font-mono outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        ) : !hideVendor ? (
          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-700 mb-1 flex items-center gap-1">
              <Building2 className="w-3 h-3 text-slate-500" />
              <span>Đơn vị thực hiện / Tự xử lý</span>
            </label>
            <input
              type="text"
              placeholder="Tổ kỹ thuật tự xử lý / Tên cửa hàng..."
              value={value.repairVendor}
              onChange={(e) => onChange({ ...value, repairVendor: e.target.value })}
              className="w-full p-2 border border-slate-300 rounded-xl bg-white text-xs outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        ) : (
          <div className="flex items-end pb-1 text-[11px] text-amber-800">
            Sửa lẻ ngoài hợp đồng / nội bộ tự khắc phục
          </div>
        )}
      </div>

      {isContract && !hideVendor && (
        <div>
          <label className="block text-[11px] font-bold uppercase text-indigo-800 mb-1 flex items-center gap-1">
            <Building2 className="w-3 h-3 text-indigo-600" />
            <span>Công ty ký hợp đồng bảo trì / sửa chữa</span>
          </label>
          <input
            type="text"
            placeholder="VD: Công ty TNHH Thiết bị Y tế / Tin học ABC..."
            value={value.repairVendor}
            onChange={(e) => onChange({ ...value, repairVendor: e.target.value })}
            className="w-full p-2 border border-indigo-200 rounded-xl bg-white text-xs outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
      )}
    </div>
  );
}
