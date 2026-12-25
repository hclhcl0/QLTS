import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  Edit3,
  FileSpreadsheet,
  Filter,
  Loader2,
  PackagePlus,
  Plus,
  RefreshCw,
  Search,
  AlertCircle,
} from 'lucide-react';
import { apiDownload, apiGet, apiPost } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { Asset, Department, MANAGING_UNIT_LABELS } from '../types';
import { useToast } from '../components/ui/Toast';
import StatusBadge from '../components/ui/StatusBadge';
import AssetQuickDrawer from '../components/AssetQuickDrawer';
import { formatVoucherDateVi, getWarehouseStepMeta } from '../utils/stockVoucher';

interface NewAssetsReportResponse {
  summary: {
    totalAssets: number;
    totalQty: number;
    totalValue: number;
    pendingSignatureCount: number;
    confirmedReceiptCount: number;
    confirmedIssueCount: number;
    withReceiptCode: number;
    withIssueCode: number;
    fullyDocumented: number;
    missingReceiptCount: number;
    missingIssueCount: number;
    pendingDistributionCount: number;
  };
  byUnit: Array<{
    unit: string;
    count: number;
    qty: number;
    value: number;
    withReceipt: number;
    withIssue: number;
    confirmedImport: number;
    confirmedIssue: number;
  }>;
  byDepartment: Array<{
    departmentId: number;
    departmentCode: string;
    departmentName: string;
    count: number;
    qty: number;
    value: number;
    confirmedIssue: number;
  }>;
  byMonth: Array<{
    month: string;
    receiptCount: number;
    issueCount: number;
    assetCount: number;
    totalValue: number;
  }>;
  assets: Asset[];
}

const formatVnd = (val?: number | null) => {
  if (!val) return '0 đ';
  return `${Math.round(val).toLocaleString('vi-VN')} đ`;
};

const CURRENT_YEAR = new Date().getFullYear();
const YEAR_OPTIONS = Array.from({ length: 6 }, (_, i) => String(CURRENT_YEAR - i));

export default function NewAssetsReport() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();

  const canManage = ['ADMIN', 'MANAGER_DUOC', 'MANAGER_CNTT', 'MANAGER_TCHC'].includes(
    user?.role || ''
  );
  const roleLockedUnit =
    user?.role === 'MANAGER_CNTT'
      ? 'CNTT'
      : user?.role === 'MANAGER_DUOC'
      ? 'DUOC'
      : user?.role === 'MANAGER_TCHC'
      ? 'TCHC'
      : '';

  const [managingUnit, setManagingUnit] = useState<string>(roleLockedUnit || 'ALL');
  const [departmentId, setDepartmentId] = useState<string>('');
  const [year, setYear] = useState<string>('');
  const [voucherState, setVoucherState] = useState<string>('ALL');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [searchInput, setSearchInput] = useState<string>('');
  const [drawerAssetId, setDrawerAssetId] = useState<number | null>(null);
  const [exportingReport, setExportingReport] = useState(false);
  const [busyActionKey, setBusyActionKey] = useState<string | null>(null);

  const { data: departments = [] } = useQuery<Department[]>({
    queryKey: ['departments'],
    queryFn: () => apiGet('/departments'),
  });

  const queryParamsString = useMemo(() => {
    const p = new URLSearchParams();
    const effectiveUnit = roleLockedUnit || managingUnit;
    if (effectiveUnit && effectiveUnit !== 'ALL') p.set('managingUnit', effectiveUnit);
    if (departmentId) p.set('departmentId', departmentId);
    if (year) p.set('year', year);
    if (voucherState && voucherState !== 'ALL') p.set('voucherState', voucherState);
    if (fromDate) p.set('fromDate', fromDate);
    if (toDate) p.set('toDate', toDate);
    if (searchInput.trim()) p.set('search', searchInput.trim());
    return p.toString();
  }, [roleLockedUnit, managingUnit, departmentId, year, voucherState, fromDate, toDate, searchInput]);

  const { data, isLoading, isFetching, error, refetch } = useQuery<NewAssetsReportResponse>({
    queryKey: ['new-assets-report', queryParamsString],
    queryFn: () =>
      apiGet(`/assets/new-assets-report${queryParamsString ? `?${queryParamsString}` : ''}`),
  });

  const summary = data?.summary || {
    totalAssets: 0,
    totalQty: 0,
    totalValue: 0,
    pendingSignatureCount: 0,
    confirmedReceiptCount: 0,
    confirmedIssueCount: 0,
    withReceiptCode: 0,
    withIssueCode: 0,
    fullyDocumented: 0,
    missingReceiptCount: 0,
    missingIssueCount: 0,
    pendingDistributionCount: 0,
  };

  const handleExportReport = async () => {
    setExportingReport(true);
    try {
      await apiDownload(
        `/export/new-assets-report${queryParamsString ? `?${queryParamsString}` : ''}`,
        `BaoCao_TaiSanMoi_${new Date().toISOString().slice(0, 10)}.xlsx`
      );
    } catch (err: any) {
      toast.error(err?.message || 'Không thể xuất báo cáo Excel');
    } finally {
      setExportingReport(false);
    }
  };

  const handleDownloadOfficialVoucher = async (asset: Asset, type: 'C30' | 'C31') => {
    const key = `dl-${asset.id}-${type}`;
    setBusyActionKey(key);
    try {
      const prefix = type === 'C30' ? 'PhieuNhapKho_C30HD' : 'PhieuXuatKho_C31HD';
      const safeCode = (asset.assetCode || String(asset.id)).replace(/[^a-zA-Z0-9_-]/g, '_');
      await apiDownload(`/export/voucher/${asset.id}?type=${type}`, `${prefix}_${safeCode}.xlsx`);
    } catch (err: any) {
      toast.error(err?.message || `Không thể xuất phiếu ${type}-HD`);
    } finally {
      setBusyActionKey(null);
    }
  };

  const handleConfirmWarehouse = async (asset: Asset, action: 'IMPORT' | 'ISSUE') => {
    if (!canManage) return;
    const key = `cfm-${asset.id}-${action}`;
    setBusyActionKey(key);
    try {
      await apiPost(`/assets/${asset.id}/confirm-warehouse`, { action });
      toast.success(
        action === 'IMPORT'
          ? `Đã xác nhận Nhập kho chính thức cho ${asset.assetCode}`
          : `Đã xác nhận Xuất kho chính thức cho ${asset.assetCode}`
      );
      queryClient.invalidateQueries({ queryKey: ['new-assets-report'] });
      queryClient.invalidateQueries({ queryKey: ['assets'] });
      queryClient.invalidateQueries({ queryKey: ['asset', asset.id] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] });
    } catch (err: any) {
      toast.error(err?.message || 'Không thể xác nhận nhập/xuất kho chính thức');
    } finally {
      setBusyActionKey(null);
    }
  };

  const resetFilters = () => {
    setManagingUnit(roleLockedUnit || 'ALL');
    setDepartmentId('');
    setYear('');
    setVoucherState('ALL');
    setFromDate('');
    setToDate('');
    setSearchInput('');
  };

  const hasActiveFilters = Boolean(
    (!roleLockedUnit && managingUnit !== 'ALL') ||
      departmentId ||
      year ||
      voucherState !== 'ALL' ||
      fromDate ||
      toDate ||
      searchInput.trim()
  );

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight flex items-center gap-2">
            <ClipboardCheck className="w-6 h-6 text-emerald-600 shrink-0" />
            <span>Thống Kê &amp; Báo Cáo Tài Sản Mới</span>
          </h1>
          <p className="text-xs sm:text-[13px] text-slate-500 mt-0.5">
            Quy trình: Nhập trên phần mềm &rarr; Xuất Excel mẫu C30-HD / C31-HD ký giấy &rarr; Bấm xác nhận Nhập kho / Xuất kho chính thức
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>

          <button
            type="button"
            onClick={handleExportReport}
            disabled={exportingReport || isLoading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold cursor-pointer disabled:opacity-60"
          >
            {exportingReport ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileSpreadsheet className="w-3.5 h-3.5" />
            )}
            <span>Xuất Excel Báo cáo</span>
          </button>

          {canManage && (
            <button
              type="button"
              onClick={() => navigate('/assets/new')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-cyan-700 hover:bg-cyan-800 text-white text-xs font-semibold shadow-2xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm tài sản mới</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Bento Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-slate-200/85 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Tổng tài sản mới theo dõi</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-heading text-2xl font-bold text-slate-900 tabular-nums">
              {summary.totalAssets.toLocaleString('vi-VN')}
            </span>
            <span className="text-xs text-slate-500">bản ghi · {summary.totalQty} ĐVT</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500">
            Chờ phân bổ sử dụng: <strong className="text-amber-700">{summary.pendingDistributionCount}</strong>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/85 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Tổng giá trị tài sản mới</div>
          <div className="mt-1.5 font-heading text-2xl font-bold text-blue-700 tabular-nums">
            {formatVnd(summary.totalValue)}
          </div>
          <div className="mt-2 text-[11px] text-slate-500">
            Tính theo Đơn giá × Số lượng thực tế
          </div>
        </div>

        <div className="rounded-2xl border border-amber-200/90 bg-amber-50/45 p-4">
          <div className="text-xs font-medium text-amber-900">Đang chờ ký giấy (C30/C31)</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-heading text-2xl font-bold text-amber-800 tabular-nums">
              {summary.pendingSignatureCount}
            </span>
            <span className="text-xs text-amber-800">tài sản chưa nhập kho chính thức</span>
          </div>
          <div className="mt-2 text-[11px] text-amber-800">
            Đã cấp số PNK C30: <strong>{summary.withReceiptCode}</strong> · Số PXK C31: <strong>{summary.withIssueCode}</strong>
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-200/90 bg-emerald-50/45 p-4">
          <div className="text-xs font-medium text-emerald-900">Đã xác nhận chính thức</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-heading text-2xl font-bold text-emerald-800 tabular-nums">
              {summary.confirmedReceiptCount}
            </span>
            <span className="text-xs text-emerald-700">đã nhập kho CT · {summary.confirmedIssueCount} đã xuất kho CT</span>
          </div>
          <div className="mt-2 text-[11px] text-emerald-700">
            Hoàn tất cả Nhập &amp; Xuất CT: <strong>{summary.fullyDocumented}</strong>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-2xl border border-slate-200/85 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700">
            <Filter className="w-3.5 h-3.5 text-cyan-600" />
            <span>Bộ lọc báo cáo &amp; theo dõi ký giấy</span>
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Xóa bộ lọc
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <div className="lg:col-span-2 relative">
            <Search className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Tìm mã TS, tên máy, số PNK/PXK, người giao/nhận..."
              className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-cyan-500"
            />
          </div>

          <select
            value={roleLockedUnit || managingUnit}
            disabled={Boolean(roleLockedUnit)}
            onChange={(e) => setManagingUnit(e.target.value)}
            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
          >
            <option value="ALL">Tất cả khối quản lý</option>
            <option value="CNTT">Tổ CNTT</option>
            <option value="DUOC">Khoa Dược (TBYT)</option>
            <option value="TCHC">Phòng TCHC</option>
          </select>

          <select
            value={departmentId}
            onChange={(e) => setDepartmentId(e.target.value)}
            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">Tất cả Khoa / Phòng</option>
            {departments.map((d) => (
              <option key={d.id} value={String(d.id)}>
                {d.name}
              </option>
            ))}
          </select>

          <select
            value={voucherState}
            onChange={(e) => setVoucherState(e.target.value)}
            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">Tất cả trạng thái ký &amp; nhập kho</option>
            <option value="CHO_KY_GIAY">Chờ ký giấy C30/C31</option>
            <option value="DA_NHAP_KHO">Đã nhập kho chính thức (C30)</option>
            <option value="DA_XUAT_KHO">Đã xuất kho chính thức (C31)</option>
            <option value="FULL">Hoàn tất cả Nhập &amp; Xuất chính thức</option>
            <option value="HAS_RECEIPT">Đã có số PNK (C30-HD)</option>
            <option value="HAS_ISSUE">Đã có số PXK (C31-HD)</option>
            <option value="MISSING_RECEIPT">Chưa nhập kho chính thức / Thiếu C30</option>
            <option value="MISSING_ISSUE">Chưa xuất kho chính thức / Thiếu C31</option>
            <option value="CHO_PHAN_BO">Đang chờ phân bổ</option>
          </select>

          <select
            value={year}
            onChange={(e) => setYear(e.target.value)}
            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">Tất cả các năm</option>
            {YEAR_OPTIONS.map((y) => (
              <option key={y} value={y}>
                Năm {y}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
          <label className="flex items-center gap-1.5">
            <span>Từ ngày:</span>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="px-2 py-1 border border-slate-300 rounded-lg text-xs"
            />
          </label>
          <label className="flex items-center gap-1.5">
            <span>Đến ngày:</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="px-2 py-1 border border-slate-300 rounded-lg text-xs"
            />
          </label>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{(error as any)?.message || 'Lỗi tải dữ liệu báo cáo'}</span>
        </div>
      )}

      {/* Charts & Breakdown Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 rounded-2xl border border-slate-200/85 bg-white p-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="font-heading text-sm font-semibold text-slate-900">
                Biểu đồ Nhập kho (C30) &amp; Xuất kho (C31) theo tháng
              </h2>
              <p className="text-[11px] text-slate-500">Số lượng tài sản lập phiếu hoặc đã xác nhận theo từng tháng</p>
            </div>
          </div>

          {data?.byMonth && data.byMonth.length > 0 ? (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.byMonth} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="receiptCount" name="Phiếu nhập C30" fill="#10b981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="issueCount" name="Phiếu xuất C31" fill="#0891b2" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="assetCount" name="Tổng TS mới" fill="#6366f1" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-60 flex flex-col items-center justify-center text-slate-400 text-xs">
              <PackagePlus className="w-8 h-8 mb-2 opacity-60" />
              <span>Chưa có dữ liệu tài sản mới trong bộ lọc hiện tại</span>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-slate-200/85 bg-white p-4 space-y-4">
          <div>
            <h2 className="font-heading text-sm font-semibold text-slate-900 mb-2">
              Phân bổ theo Khối quản lý
            </h2>
            <div className="space-y-2">
              {(data?.byUnit || []).map((u) => (
                <div
                  key={u.unit}
                  className="rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-semibold text-slate-800">
                      {(MANAGING_UNIT_LABELS as Record<string, string>)[u.unit] || u.unit}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Nhập CT: {u.confirmedImport}/{u.count} · Xuất CT: {u.confirmedIssue}/{u.count}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-bold text-slate-900 tabular-nums">{u.count} TS</div>
                    <div className="text-[11px] text-blue-700 tabular-nums">{formatVnd(u.value)}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {data?.byDepartment && data.byDepartment.length > 0 && (
            <div>
              <h3 className="font-heading text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">
                Khoa / Phòng tiếp nhận nhiều nhất
              </h3>
              <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 pr-1">
                {data.byDepartment.slice(0, 8).map((d) => (
                  <div key={d.departmentId} className="py-1.5 flex items-center justify-between text-xs gap-2">
                    <span className="truncate font-medium text-slate-700" title={d.departmentName}>
                      {d.departmentName}
                    </span>
                    <span className="shrink-0 text-slate-500 tabular-nums">
                      {d.count} TS · {formatVnd(d.value)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Detailed Ledger Table */}
      <div className="rounded-2xl border border-slate-200/85 bg-white overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-emerald-600" />
            <h2 className="font-heading text-sm font-semibold text-slate-900">
              Bảng chi tiết Tài sản mới &amp; Trạng thái Nhập/Xuất kho (C30-HD / C31-HD)
            </h2>
          </div>
          <span className="text-xs text-slate-500">
            Hiển thị <strong className="text-slate-800">{data?.assets?.length || 0}</strong> tài sản
          </span>
        </div>

        {isLoading ? (
          <div className="p-10 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-cyan-600" /> Đang tải dữ liệu báo cáo...
          </div>
        ) : !data?.assets || data.assets.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-slate-600">
              Chưa có tài sản mới hoặc chứng từ nhập/xuất kho khớp điều kiện lọc.
            </p>
            {canManage && (
              <button
                type="button"
                onClick={() => navigate('/assets/new')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-cyan-700 hover:bg-cyan-800 text-white text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Thêm tài sản mới ngay
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                  <th className="py-2.5 px-2.5">Mã / Tên tài sản</th>
                  <th className="py-2.5 px-2.5">Khoa · SL &amp; Giá trị</th>
                  <th className="py-2.5 px-2.5">Phiếu nhập (C30-HD)</th>
                  <th className="py-2.5 px-2.5">Phiếu xuất (C31-HD)</th>
                  <th className="py-2.5 px-2.5">Ký giấy / Kho CT</th>
                  <th className="py-2.5 px-2.5 text-right">Xuất &amp; Xác nhận</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.assets.map((asset) => {
                  const qty = asset.actualQuantity ?? asset.bookQuantity ?? 1;
                  const lineTotal = (Number(asset.originalPrice) || 0) * qty;
                  const stepMeta = getWarehouseStepMeta(asset);
                  const stepBadgeClass =
                    stepMeta.tone === 'cyan'
                      ? 'border-cyan-200 bg-cyan-50 text-cyan-800'
                      : stepMeta.tone === 'emerald'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-amber-200 bg-amber-50 text-amber-900';

                  return (
                    <tr key={asset.id} className="hover:bg-slate-50/70 align-top">
                      <td className="py-2.5 px-2.5 max-w-[190px]">
                        <button
                          type="button"
                          onClick={() => setDrawerAssetId(asset.id)}
                          className="text-left group cursor-pointer rounded-md"
                        >
                          <div className="font-mono font-semibold text-blue-700 group-hover:underline">
                            {asset.assetCode}
                          </div>
                          <div className="font-medium text-slate-900 line-clamp-2 mt-0.5">
                            {asset.name}
                          </div>
                        </button>
                        <div className="mt-1">
                          <StatusBadge status={asset.status} />
                        </div>
                      </td>

                      <td className="py-2.5 px-2.5 max-w-[175px]">
                        <div className="font-semibold text-slate-800 truncate">
                          {asset.managingUnit || 'TCHC'} · {asset.department?.name || 'Chưa phân bổ'}
                        </div>
                        <div className="text-[11px] text-slate-600 mt-0.5">
                          SL: <strong>{qty} {asset.unitOfMeasure || 'Cái'}</strong> · <span className="text-blue-700 font-semibold">{formatVnd(lineTotal)}</span>
                        </div>
                      </td>

                      <td className="py-2.5 px-2.5 max-w-[175px] space-y-0.5">
                        {asset.receiptVoucherCode || asset.receiptDate || asset.delivererName || asset.supplierName ? (
                          <>
                            <div className="truncate">
                              <span className="font-mono font-semibold text-emerald-800">
                                {asset.receiptVoucherCode || 'Chưa ghi số'}
                              </span>
                              {asset.receiptDate && (
                                <span className="text-slate-500 ml-1">
                                  ({formatVoucherDateVi(asset.receiptDate)})
                                </span>
                              )}
                            </div>
                            {(asset.delivererName || asset.supplierName) && (
                              <div className="text-[11px] text-slate-600 line-clamp-1">
                                {[asset.delivererName, asset.supplierName].filter(Boolean).join(' · ')}
                              </div>
                            )}
                            {asset.receiptWarehouse && (
                              <div className="text-[11px] text-slate-500 truncate">Kho: {asset.receiptWarehouse}</div>
                            )}
                          </>
                        ) : (
                          <span className="text-[11px] italic text-slate-400">Chưa ghi PNK</span>
                        )}
                      </td>

                      <td className="py-2.5 px-2.5 max-w-[175px] space-y-0.5">
                        {asset.issueVoucherCode || asset.issueDate || asset.receiverName || asset.receiverUnit ? (
                          <>
                            <div className="truncate">
                              <span className="font-mono font-semibold text-cyan-800">
                                {asset.issueVoucherCode || 'Chưa ghi số'}
                              </span>
                              {asset.issueDate && (
                                <span className="text-slate-500 ml-1">
                                  ({formatVoucherDateVi(asset.issueDate)})
                                </span>
                              )}
                            </div>
                            {(asset.receiverName || asset.receiverUnit) && (
                              <div className="text-[11px] text-slate-600 line-clamp-1">
                                {[asset.receiverName, asset.receiverUnit].filter(Boolean).join(' · ')}
                              </div>
                            )}
                            {asset.issueWarehouse && (
                              <div className="text-[11px] text-slate-500 truncate">Kho: {asset.issueWarehouse}</div>
                            )}
                          </>
                        ) : (
                          <span className="text-[11px] italic text-slate-400">Chưa ghi PXK</span>
                        )}
                      </td>

                      <td className="py-2.5 px-2.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${stepBadgeClass}`}
                        >
                          {stepMeta.isImported ? (
                            <CheckCircle2 className="w-3 h-3 shrink-0" />
                          ) : (
                            <Clock className="w-3 h-3 shrink-0" />
                          )}
                          <span>{stepMeta.shortLabel}</span>
                        </span>
                        {asset.receiptConfirmedAt && (
                          <div className="text-[10px] text-slate-500 mt-1">
                            Nhập CT: {formatVoucherDateVi(asset.receiptConfirmedAt)}
                          </div>
                        )}
                        {asset.issueConfirmedAt && (
                          <div className="text-[10px] text-slate-500">
                            Xuất CT: {formatVoucherDateVi(asset.issueConfirmedAt)}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                        <div className="flex flex-col items-end gap-1.5">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={busyActionKey !== null}
                              onClick={() => handleDownloadOfficialVoucher(asset, 'C30')}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-semibold cursor-pointer disabled:opacity-60"
                              title="Tải Excel Mẫu số C30-HD (Phiếu nhập kho) để in ký giấy"
                            >
                              <Download className="w-3 h-3" /> C30-HD
                            </button>
                            <button
                              type="button"
                              disabled={busyActionKey !== null}
                              onClick={() => handleDownloadOfficialVoucher(asset, 'C31')}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-cyan-300 bg-cyan-50 hover:bg-cyan-100 text-cyan-800 text-[11px] font-semibold cursor-pointer disabled:opacity-60"
                              title="Tải Excel Mẫu số C31-HD (Phiếu xuất kho) để in ký giấy"
                            >
                              <Download className="w-3 h-3" /> C31-HD
                            </button>
                          </div>

                          <div className="flex items-center gap-1">
                            {canManage && !stepMeta.isImported && (
                              <button
                                type="button"
                                disabled={busyActionKey !== null}
                                onClick={() => handleConfirmWarehouse(asset, 'IMPORT')}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-60"
                                title="Bấm sau khi đã ký đầy đủ Mẫu C30-HD giấy"
                              >
                                <CheckCircle2 className="w-3 h-3" /> Nhập kho CT
                              </button>
                            )}
                            {canManage && stepMeta.isImported && !stepMeta.isIssued && (
                              <button
                                type="button"
                                disabled={busyActionKey !== null}
                                onClick={() => handleConfirmWarehouse(asset, 'ISSUE')}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-cyan-700 hover:bg-cyan-800 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-60"
                                title="Bấm sau khi đã ký đầy đủ Mẫu C31-HD giấy"
                              >
                                <CheckCircle2 className="w-3 h-3" /> Xuất kho CT
                              </button>
                            )}
                            {canManage && (
                              <button
                                type="button"
                                onClick={() => setDrawerAssetId(asset.id)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-medium cursor-pointer"
                              >
                                <Edit3 className="w-3 h-3" /> Sửa
                              </button>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <AssetQuickDrawer
        assetId={drawerAssetId}
        canManage={canManage}
        onClose={() => setDrawerAssetId(null)}
        onNavigate={(to) => navigate(to)}
      />
    </div>
  );
}
