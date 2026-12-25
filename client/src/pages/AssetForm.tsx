import React, { useState, useEffect } from 'react';
import { ArrowLeft, Save, Download, Building2, Monitor, Stethoscope, Layers, ShieldCheck, AlertTriangle, Cpu, ChevronDown, ChevronUp, ClipboardList } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { apiDownload, apiGet, apiPost, apiPut } from '../lib/api';
import { AssetCategory, Department, STANDARD_FLOORS, TCHC_GROUP_OPTIONS, TCHC_GROUP_META } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../components/ui/Toast';
import StockVoucherFieldsGrid from '../components/StockVoucherFieldsGrid';
import HardwareSpecsFieldsGrid from '../components/HardwareSpecsFieldsGrid';
import {
  ComputerHardwareSpecs,
  formatHardwareSpecsSummary,
  hasHardwareSpecs,
  isComputerAssetLike,
  parseHardwareSpecs,
  serializeHardwareSpecs,
} from '../utils/hardwareSpecs';
import {
  EMPTY_STOCK_VOUCHER,
  StockVoucherFormValues,
  extractStockVoucherValues,
  hasStockVoucherInfo,
  serializeStockVoucherPayload,
} from '../utils/stockVoucher';

const FALLBACK_CATEGORIES: AssetCategory[] = [
  { id: 1, code: 'DUOC', name: 'Trang thiết bị Y tế (Khoa Dược quản lý)', description: 'Máy xét nghiệm, siêu âm, chẩn đoán, vắc xin...' },
  { id: 2, code: 'CNTT', name: 'Thiết bị Công nghệ thông tin (Tổ CNTT quản lý)', description: 'PC, Laptop, Máy in, Scan, Mạng, Server...' },
  { id: 3, code: 'TCHC', name: 'Trang bị Hành chính & Nội thất (Phòng TCHC)', description: 'Bàn ghế, tủ kệ, gia dụng, xe phục vụ...' },
  { id: 4, code: 'TBVP_TOANHA', name: 'Cơ điện & Hạ tầng Tòa nhà M&E (Phòng TCHC)', description: 'Điện chiếu sáng, HVAC, PCCC, Cấp thoát nước' }
];

const FLOORS = STANDARD_FLOORS;

export default function AssetForm() {
  const { user } = useAuth();
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const isEdit = Boolean(id);

  const [categories, setCategories] = useState<AssetCategory[]>(FALLBACK_CATEGORIES);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(false);
  const [pageLoading, setPageLoading] = useState(isEdit);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Determine initial managingUnit and default category code by role
  const isCntt = user?.role === 'MANAGER_CNTT';
  const isDuoc = user?.role === 'MANAGER_DUOC';
  const isTchc = user?.role === 'MANAGER_TCHC';
  const isAdmin = user?.role === 'ADMIN';

  const defaultRoleUnit = isCntt ? 'CNTT' : isTchc ? 'TCHC' : 'DUOC';

  const [formData, setFormData] = useState({
    assetCode: '',
    oldAssetCode: '',
    name: '',
    categoryId: isCntt ? '2' : isTchc ? '3' : '1',
    departmentId: '1',
    managingUnit: defaultRoleUnit,
    assetGroup: '',
    floor: 'Tầng 1',
    buildingAsset: 0,
    location: 'Cơ sở 1',
    locationDetail: '',
    assignedTo: '',
    yearInUse: new Date().getFullYear().toString(),
    bookQuantity: '1',
    originalPrice: '',
    depreciationRate: '10',
    fundingSource: 'Nguồn ngân sách nhà nước cấp',
    decisionNumber: '',
    manufacturer: '',
    countryOfOrigin: '',
    specifications: '',
    status: 'DANG_SU_DUNG',
    note: ''
  });
  const [hwSpecs, setHwSpecs] = useState<ComputerHardwareSpecs>({});
  const [manualHardwareToggle, setManualHardwareToggle] = useState<boolean | null>(null);
  const [voucherValues, setVoucherValues] = useState<StockVoucherFormValues>(() =>
    extractStockVoucherValues(null, { isCreate: !isEdit, creatorName: user?.fullName || '' })
  );
  const [showVoucherSection, setShowVoucherSection] = useState<boolean>(() => !isEdit);

  // Filter categories strictly according to user role
  const allowedCategories = categories.filter(c => {
    if (!user || user.role === 'ADMIN') return true;
    if (isCntt) return c.code === 'CNTT';
    if (isDuoc) return c.code === 'DUOC';
    if (isTchc) return c.code === 'TCHC' || c.code === 'TBVP_TOANHA';
    return true;
  });

  useEffect(() => {
    let isMounted = true;
    const init = async () => {
      if (isEdit) setPageLoading(true);
      setFetchError(null);
      try {
        const [cRes, dRes] = await Promise.allSettled([
          apiGet('/categories'),
          apiGet('/departments')
        ]);
        let loadedCats = FALLBACK_CATEGORIES;
        if (cRes.status === 'fulfilled' && Array.isArray(cRes.value) && cRes.value.length > 0) {
          loadedCats = cRes.value;
          if (isMounted) setCategories(loadedCats);
        }
        if (dRes.status === 'fulfilled' && Array.isArray(dRes.value)) {
          if (isMounted) setDepartments(dRes.value);
        }

        if (isEdit && id) {
          const assetData = await apiGet(`/assets/${id}`);
          if (!isMounted) return;
          if (assetData) {
            const matchedCat = loadedCats.find(c => c.id === assetData.categoryId) ||
                               loadedCats.find(c => c.code === assetData.managingUnit) ||
                               loadedCats[0];

            setFormData({
              assetCode: assetData.assetCode || '',
              oldAssetCode: assetData.oldAssetCode || '',
              name: assetData.name || '',
              categoryId: (assetData.categoryId || matchedCat?.id || 1).toString(),
              departmentId: (assetData.departmentId || 1).toString(),
              managingUnit: assetData.managingUnit || defaultRoleUnit,
              assetGroup: assetData.assetGroup || '',
              floor: assetData.floor || '',
              buildingAsset: assetData.buildingAsset || 0,
              location: assetData.location || 'Cơ sở 1',
              locationDetail: assetData.locationDetail || '',
              assignedTo: assetData.assignedTo || '',
              yearInUse: assetData.yearInUse !== null && assetData.yearInUse !== undefined ? assetData.yearInUse.toString() : '',
              bookQuantity: assetData.bookQuantity !== null && assetData.bookQuantity !== undefined ? assetData.bookQuantity.toString() : '1',
              originalPrice: assetData.originalPrice !== null && assetData.originalPrice !== undefined ? assetData.originalPrice.toString() : '',
              depreciationRate: assetData.depreciationRate !== null && assetData.depreciationRate !== undefined ? assetData.depreciationRate.toString() : '10',
              fundingSource: assetData.fundingSource || 'Nguồn ngân sách nhà nước cấp',
              decisionNumber: assetData.decisionNumber || '',
              manufacturer: assetData.manufacturer || '',
              countryOfOrigin: assetData.countryOfOrigin || '',
              specifications: assetData.specifications || '',
              status: assetData.status || 'DANG_SU_DUNG',
              note: assetData.note || ''
            });
            const parsedHw = parseHardwareSpecs(assetData.hardwareSpecs);
            setHwSpecs(parsedHw);
            if (Object.keys(parsedHw).length > 0) {
              setManualHardwareToggle(true);
            }
            setVoucherValues(extractStockVoucherValues(assetData, { creatorName: user?.fullName || '' }));
            if (hasStockVoucherInfo(assetData)) {
              setShowVoucherSection(true);
            }
          } else {
            if (isMounted) setFetchError('Không tìm thấy dữ liệu thiết bị.');
          }
        } else {
          // Set initial category correctly for current role
          const targetCode = isCntt ? 'CNTT' : isTchc ? 'TCHC' : 'DUOC';
          const matchCat = loadedCats.find(c => c.code === targetCode) || loadedCats[0];
          if (matchCat && isMounted) {
            setFormData(prev => ({
              ...prev,
              categoryId: matchCat.id.toString(),
              managingUnit: targetCode
            }));
          }
          if (isMounted) {
            setVoucherValues(
              extractStockVoucherValues(null, { isCreate: true, creatorName: user?.fullName || '' })
            );
          }
        }
      } catch (e: any) {
        console.error('Error initializing form:', e);
        if (isMounted) setFetchError(e.message || 'Lỗi khi tải dữ liệu thiết bị');
      } finally {
        if (isMounted) setPageLoading(false);
      }
    };
    init();
    return () => { isMounted = false; };
  }, [id, isEdit]);

  // When category changes, auto set managing unit
  const handleCategoryChange = (catIdStr: string) => {
    const catId = parseInt(catIdStr);
    const cat = categories.find(c => c.id === catId);
    let mUnit = 'DUOC';
    let isBuilding = 0;

    if (cat?.code === 'CNTT') {
      mUnit = 'CNTT';
      isBuilding = 0;
    } else if (cat?.code === 'TCHC') {
      mUnit = 'TCHC';
      isBuilding = 0;
    } else if (cat?.code === 'TBVP_TOANHA') {
      mUnit = 'TCHC';
      isBuilding = 1;
    } else {
      mUnit = 'DUOC';
      isBuilding = 0;
    }

    // Role override
    if (isCntt) mUnit = 'CNTT';
    if (isDuoc) mUnit = 'DUOC';
    if (isTchc) mUnit = 'TCHC';

    setFormData(prev => {
      const nextScope = isBuilding === 1 ? 'ME' : 'HC';
      const currentMeta = prev.assetGroup ? TCHC_GROUP_META[prev.assetGroup] : null;
      const keepAssetGroup =
        mUnit === 'TCHC' && currentMeta && currentMeta.scope === nextScope ? prev.assetGroup : '';
      return {
        ...prev,
        categoryId: catIdStr,
        managingUnit: mUnit,
        buildingAsset: isBuilding,
        assetGroup: keepAssetGroup,
      };
    });
  };

  const saveAsset = async (postAction: 'SAVE' | 'EXPORT_C30' | 'EXPORT_C31' = 'SAVE') => {
    setFormError(null);
    if (!formData.assetCode || !formData.name || !formData.categoryId || !formData.departmentId) {
      const msg = 'Vui lòng điền các trường bắt buộc: Mã tài sản, Tên tài sản, Danh mục, Khoa phòng';
      setFormError(msg);
      toast.warning(msg);
      return;
    }

    setLoading(true);
    try {
      const qtyNum = formData.bookQuantity ? Math.max(1, parseInt(formData.bookQuantity, 10) || 1) : 1;
      const payload = {
        ...formData,
        hardwareSpecs: serializeHardwareSpecs(hwSpecs),
        ...serializeStockVoucherPayload(voucherValues),
        assetGroup: formData.managingUnit === 'TCHC' && formData.assetGroup ? formData.assetGroup : null,
        floor: formData.floor || null,
        categoryId: parseInt(formData.categoryId),
        departmentId: parseInt(formData.departmentId),
        bookQuantity: qtyNum,
        actualQuantity: qtyNum,
        yearInUse: formData.yearInUse ? parseInt(formData.yearInUse) : undefined,
        originalPrice: formData.originalPrice ? parseFloat(formData.originalPrice) : undefined,
        depreciationRate: formData.depreciationRate ? parseFloat(formData.depreciationRate) : undefined,
      };

      const saved = isEdit && id
        ? await apiPut(`/assets/${id}`, payload)
        : await apiPost('/assets', payload);

      toast.success(
        isEdit
          ? 'Cập nhật thông tin thiết bị thành công!'
          : 'Đã lưu tài sản (Chờ ký giấy C30/C31 trước khi Nhập kho chính thức)!'
      );

      if (saved?.id && (postAction === 'EXPORT_C30' || postAction === 'EXPORT_C31')) {
        const type = postAction === 'EXPORT_C30' ? 'C30' : 'C31';
        const prefix = type === 'C30' ? 'PhieuNhapKho_C30HD' : 'PhieuXuatKho_C31HD';
        const safeCode = (saved.assetCode || String(saved.id)).replace(/[^a-zA-Z0-9_-]/g, '_');
        await apiDownload(`/export/voucher/${saved.id}?type=${type}`, `${prefix}_${safeCode}.xlsx`);
      }

      queryClient.invalidateQueries({ queryKey: ['assets'] });
      queryClient.invalidateQueries({ queryKey: ['new-assets-report'] });
      if (id) queryClient.invalidateQueries({ queryKey: ['asset', Number(id)] });
      navigate(saved?.id ? `/assets/${saved.id}` : '/assets');
    } catch (e: any) {
      const msg = e.message || 'Lỗi khi lưu thiết bị';
      setFormError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveAsset('SAVE');
  };

  if (pageLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-28 space-y-3">
        <div className="w-9 h-9 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
        <p className="text-sm font-medium text-slate-600">Đang tải thông tin thiết bị...</p>
      </div>
    );
  }

  if (fetchError) {
    return (
      <div className="max-w-md mx-auto my-16 p-6 bg-white rounded-2xl border border-rose-200 text-center space-y-4 shadow-xs">
        <div className="w-11 h-11 mx-auto rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center">
          <AlertTriangle className="w-6 h-6" />
        </div>
        <h3 className="font-heading font-semibold text-base text-slate-900">Không thể tải thông tin thiết bị</h3>
        <p className="text-xs text-slate-500">{fetchError}</p>
        <button
          type="button"
          onClick={() => navigate('/assets')}
          className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-md text-xs font-medium cursor-pointer transition"
        >
          Quay lại danh sách thiết bị
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-16">
      {/* Top Header */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => navigate(-1)}
          aria-label="Quay lại"
          className="p-2 hover:bg-slate-100 rounded-md text-slate-500 cursor-pointer transition"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h1 className="font-heading text-xl sm:text-2xl font-semibold text-slate-900">
            {isEdit ? 'Chỉnh sửa thông tin thiết bị' : 'Thêm mới thiết bị & Tài sản'}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Phân loại vào 1 trong 3 khối: <strong className="font-medium text-slate-700">Khoa Dược (TBYT)</strong>,{' '}
            <strong className="font-medium text-slate-700">Tổ CNTT</strong> hoặc{' '}
            <strong className="font-medium text-slate-700">Phòng TCHC</strong>
          </p>
        </div>
      </div>

      <div className="bg-white rounded-2xl shadow-xs border border-slate-200/80 p-6 sm:p-8">
        <form onSubmit={handleSubmit} className="space-y-6">
          {formError && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex items-center gap-2.5 text-xs text-rose-700 font-medium">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* SECTION 1: PHÂN LOẠI & ĐỊNH DANH */}
          <div className="space-y-4">
            <h3 className="font-heading text-xs font-semibold text-slate-900 border-b border-slate-100 pb-2 uppercase tracking-wider flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-blue-700 text-white flex items-center justify-center text-[10px]">1</span>
              Định danh & Phân loại danh mục
            </h3>

            {/* Role indicator banner */}
            {!isAdmin && (
              <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-xl flex items-center gap-2 text-xs font-medium text-blue-800">
                <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0" />
                <span>
                  {isCntt
                    ? 'Quyền hạn Tổ CNTT: Chỉ thêm & quản lý tài sản thuộc danh mục Thiết bị CNTT.'
                    : isDuoc
                    ? 'Quyền hạn Khoa Dược: Chỉ thêm & quản lý tài sản thuộc danh mục Trang thiết bị Y tế.'
                    : isTchc
                    ? 'Quyền hạn Phòng TCHC: Chỉ thêm & quản lý tài sản thuộc danh mục Hành chính & Tòa nhà.'
                    : 'Phân quyền theo đơn vị của bạn.'}
                </span>
              </div>
            )}

            {/* Category Cards Selector */}
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-2">
                Danh mục quản lý tài sản (*)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {allowedCategories.map(c => (
                  <div
                    key={c.id}
                    onClick={() => handleCategoryChange(c.id.toString())}
                    className={`p-3.5 rounded-xl border-2 cursor-pointer transition flex items-start gap-3 ${
                      formData.categoryId === c.id.toString()
                        ? 'border-blue-600 bg-blue-50/60 shadow-xs'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className={`p-2 rounded-lg ${
                      c.code === 'DUOC' ? 'bg-emerald-100 text-emerald-700' :
                      c.code === 'CNTT' ? 'bg-blue-100 text-blue-700' :
                      c.code === 'TBVP_TOANHA' ? 'bg-orange-100 text-orange-700' :
                      'bg-amber-100 text-amber-700'
                    }`}>
                      {c.code === 'DUOC' ? <Stethoscope className="w-4 h-4" /> :
                       c.code === 'CNTT' ? <Monitor className="w-4 h-4" /> :
                       c.code === 'TBVP_TOANHA' ? <Layers className="w-4 h-4" /> :
                       <Building2 className="w-4 h-4" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-bold text-slate-900 truncate">{c.name}</div>
                      <div className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">{c.description}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {formData.managingUnit === 'TCHC' && (
              <div className="bg-amber-50/40 border border-amber-200/70 rounded-xl p-3.5">
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                  Phân nhóm tài sản TCHC ({formData.buildingAsset === 1 ? 'Cơ điện & Hạ tầng M&E' : 'Trang bị Hành chính'})
                </label>
                <select
                  value={formData.assetGroup}
                  onChange={e => setFormData({ ...formData, assetGroup: e.target.value })}
                  className="w-full md:w-1/2 border border-slate-300 rounded-xl px-3.5 py-2 text-sm focus:ring-2 focus:ring-blue-500 bg-white font-medium text-slate-800"
                >
                  <option value="">-- Chọn phân nhóm chuyên môn --</option>
                  {TCHC_GROUP_OPTIONS.filter(
                    g => g.scope === (formData.buildingAsset === 1 ? 'ME' : 'HC')
                  ).map(g => (
                    <option key={g.value} value={g.value}>
                      {g.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Mã tài sản (*)</label>
                <input 
                  type="text" 
                  required
                  placeholder="Ví dụ: VT/PKDK-001, TSPK008, BXN 03..."
                  value={formData.assetCode}
                  onChange={e => setFormData({ ...formData, assetCode: e.target.value })}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1 flex items-center justify-between">
                  <span>Mã tài sản cũ</span>
                  <span className="text-[10px] font-normal text-amber-700 lowercase">(trước chuyển đổi / kiểm kê)</span>
                </label>
                <input 
                  type="text" 
                  placeholder="Ví dụ: MH/PKDK-029; CPU/PKDK-029 hoặc mã sổ sách cũ"
                  value={formData.oldAssetCode}
                  onChange={e => setFormData({ ...formData, oldAssetCode: e.target.value })}
                  className="w-full border border-amber-300 rounded-xl px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-amber-500 font-medium text-amber-950 bg-amber-50/40"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Tên thiết bị / Tài sản (*)</label>
              <input 
                type="text" 
                required
                placeholder="Ví dụ: Máy xét nghiệm sinh hóa tự động, Bộ máy vi tính Dell Optiplex..."
                value={formData.name}
                onChange={e => setFormData({ ...formData, name: e.target.value })}
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 font-medium"
              />
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Khoa / Phòng sử dụng (*)</label>
                <select 
                  required
                  value={formData.departmentId}
                  onChange={e => {
                    const deptIdStr = e.target.value;
                    const foundDept = departments.find(d => d.id.toString() === deptIdStr);
                    setFormData(prev => ({
                      ...prev,
                      departmentId: deptIdStr,
                      ...(foundDept?.location ? { location: foundDept.location } : {})
                    }));
                  }}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 bg-white font-medium"
                >
                  {departments.map(d => (
                    <option key={d.id} value={d.id}>
                      {d.code} - {d.name.replace(/\s*\((?:Cơ sở|Cs)\s*[12]\)/gi, '')}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Trạng thái thiết bị (*)</label>
                <select 
                  value={formData.status}
                  onChange={e => setFormData({ ...formData, status: e.target.value as any })}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 bg-white font-medium"
                >
                  <option value="DANG_SU_DUNG">Đang sử dụng</option>
                  <option value="BAO_TRI">Bảo trì / Sửa chữa</option>
                  <option value="HONG">Hỏng / Đề nghị sửa</option>
                  <option value="CHO_PHAN_BO">Chờ phân bổ</option>
                  <option value="CHO_THANH_LY">Chờ thanh lý</option>
                  <option value="KHONG_SU_DUNG">Không sử dụng</option>
                </select>
              </div>
            </div>
          </div>

          {/* SECTION 2: VỊ TRÍ & SỬ DỤNG */}
          <div className="space-y-4 pt-4 border-t border-slate-100">
            <h3 className="text-xs font-bold text-slate-900 border-b border-slate-100 pb-2 uppercase tracking-wider flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center text-[10px]">2</span>
              Vị trí & Cán bộ phụ trách
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Cơ sở đặt máy</label>
                <select 
                  value={formData.location}
                  onChange={e => setFormData({ ...formData, location: e.target.value })}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm focus:ring-2 focus:ring-blue-500 bg-white"
                >
                  <option value="Cơ sở 1">Cơ sở 1 (118 Lê Đình Lý)</option>
                  <option value="Cơ sở 2">Cơ sở 2 (Bàn Thạch)</option>
                </select>
              </div>

              {formData.buildingAsset === 1 && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Tầng tòa nhà</label>
                  <select 
                    value={formData.floor}
                    onChange={e => setFormData({ ...formData, floor: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm focus:ring-2 focus:ring-blue-500 bg-white font-semibold text-orange-800"
                  >
                    <option value="">-- Không theo tầng / Dùng chung --</option>
                    {FLOORS.map(fl => (
                      <option key={fl} value={fl}>{fl}</option>
                    ))}
                  </select>
                </div>
              )}

              <div className={formData.buildingAsset === 1 ? '' : 'md:col-span-2'}>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Phòng / Vị trí chi tiết</label>
                <input 
                  type="text" 
                  placeholder="Ví dụ: Phòng tiêm chủng, Labo Xét nghiệm T6, Phòng Giám đốc..."
                  value={formData.locationDetail}
                  onChange={e => setFormData({ ...formData, locationDetail: e.target.value })}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Cán bộ phụ trách / Sử dụng</label>
                <input 
                  type="text" 
                  placeholder="Họ tên cán bộ..."
                  value={formData.assignedTo}
                  onChange={e => setFormData({ ...formData, assignedTo: e.target.value })}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Năm đưa vào sử dụng</label>
                <input 
                  type="number" 
                  placeholder="2026..."
                  value={formData.yearInUse}
                  onChange={e => setFormData({ ...formData, yearInUse: e.target.value })}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Đơn giá / Nguyên giá (VNĐ)</label>
                <input 
                  type="number" 
                  placeholder="Nhập số tiền..."
                  value={formData.originalPrice}
                  onChange={e => setFormData({ ...formData, originalPrice: e.target.value })}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Số lượng (Theo sổ &amp; Thực tế)</label>
                <input
                  type="number"
                  min={1}
                  placeholder="1"
                  value={formData.bookQuantity}
                  onChange={e => setFormData({ ...formData, bookQuantity: e.target.value })}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm focus:ring-2 focus:ring-blue-500"
                />
                {formData.originalPrice && Number(formData.originalPrice) > 0 && (
                  <p className="mt-1 text-[11px] font-medium text-emerald-700">
                    Thành tiền: {(Number(formData.originalPrice) * Math.max(1, parseInt(formData.bookQuantity, 10) || 1)).toLocaleString('vi-VN')} đ
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* SECTION 3: THÔNG SỐ KỸ THUẬT */}
          <div className="space-y-4 pt-4 border-t border-slate-100">
            <h3 className="text-xs font-bold text-slate-900 border-b border-slate-100 pb-2 uppercase tracking-wider flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center text-[10px]">3</span>
              Thông số kỹ thuật & Ghi chú
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Nguồn kinh phí hình thành</label>
                <select
                  value={formData.fundingSource}
                  onChange={e => setFormData({ ...formData, fundingSource: e.target.value })}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm focus:ring-2 focus:ring-blue-500 bg-white"
                >
                  <option value="Nguồn ngân sách nhà nước cấp">Nguồn ngân sách nhà nước cấp</option>
                  <option value="Nguồn thu dịch vụ y tế">Nguồn thu dịch vụ y tế</option>
                  <option value="Quỹ phát triển hoạt động sự nghiệp">Quỹ phát triển hoạt động sự nghiệp</option>
                  <option value="Nguồn dự án / Viện trợ phi chính phủ">Nguồn dự án / Viện trợ phi chính phủ</option>
                  <option value="Nguồn viện trợ ODA">Nguồn viện trợ ODA</option>
                  <option value="Nguồn xã hội hóa">Nguồn xã hội hóa</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Quyết định số / Căn cứ mua sắm</label>
                <input 
                  type="text" 
                  placeholder="Ví dụ: QĐ số 15/QĐ-SYT, QĐ số 28/QĐ-TTKSBT..."
                  value={formData.decisionNumber}
                  onChange={e => setFormData({ ...formData, decisionNumber: e.target.value })}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Hãng / Nước sản xuất</label>
                <input 
                  type="text" 
                  placeholder="Ví dụ: Dell (Mỹ), Olympus (Nhật Bản), Rạng Đông (Việt Nam)..."
                  value={formData.manufacturer}
                  onChange={e => setFormData({ ...formData, manufacturer: e.target.value })}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Ghi chú bổ sung</label>
                <input 
                  type="text" 
                  placeholder="Nguồn kinh phí, mua sắm năm 2026, dự án viện trợ..."
                  value={formData.note}
                  onChange={e => setFormData({ ...formData, note: e.target.value })}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="md:col-span-2 space-y-3">
                {(() => {
                  const autoComputer = isComputerAssetLike(formData.managingUnit, formData.name) || hasHardwareSpecs(hwSpecs);
                  const isHardwareOpen = manualHardwareToggle !== null ? manualHardwareToggle : autoComputer;
                  const hwSummaryPreview = formatHardwareSpecsSummary(hwSpecs);

                  return (
                    <div className={`rounded-2xl border transition-colors ${isHardwareOpen ? 'border-cyan-200 bg-cyan-50/40 p-4 space-y-3' : 'border-slate-200 bg-slate-50/60 px-4 py-2.5'}`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Cpu className="w-4 h-4 text-cyan-700" />
                          <span className="text-xs font-bold uppercase tracking-wide text-slate-800">
                            Cấu hình phần cứng máy tính (CPU, Mainboard, RAM, Ổ cứng...)
                          </span>
                          {hasHardwareSpecs(hwSpecs) && (
                            <span className="px-1.5 py-0.5 rounded bg-cyan-100 text-cyan-800 text-[10px] font-semibold">
                              Đã nhập {Object.keys(parseHardwareSpecs(hwSpecs)).length} mục
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          {isHardwareOpen && hwSummaryPreview && (
                            <button
                              type="button"
                              onClick={() => setFormData((prev) => ({ ...prev, specifications: hwSummaryPreview }))}
                              className="px-2.5 py-1 rounded-md border border-cyan-300 bg-white text-cyan-700 hover:bg-cyan-50 text-[11px] font-medium cursor-pointer"
                            >
                              Chép tóm tắt xuống mô tả
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setManualHardwareToggle(!isHardwareOpen)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-[11px] font-medium cursor-pointer"
                          >
                            {isHardwareOpen ? (
                              <>
                                <span>Thu gọn</span>
                                <ChevronUp className="w-3.5 h-3.5" />
                              </>
                            ) : (
                              <>
                                <span>Nhập thông số PC</span>
                                <ChevronDown className="w-3.5 h-3.5" />
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      {isHardwareOpen && (
                        <>
                          <HardwareSpecsFieldsGrid values={hwSpecs} onChange={setHwSpecs} />
                          {hwSummaryPreview && (
                            <div className="text-[11px] text-slate-600 bg-white/80 border border-cyan-100 rounded-xl px-3 py-1.5">
                              <span className="font-semibold text-cyan-800">Tóm tắt tự động: </span>
                              {hwSummaryPreview}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  );
                })()}
              </div>

              <div className="md:col-span-2">
                <div className={`rounded-2xl border transition-colors ${showVoucherSection ? 'border-emerald-200 bg-emerald-50/35 p-4 space-y-3' : 'border-slate-200 bg-slate-50/60 px-4 py-2.5'}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ClipboardList className="w-4 h-4 text-emerald-700" />
                      <span className="text-xs font-bold uppercase tracking-wide text-slate-800">
                        Phiếu nhập kho &amp; Phiếu xuất kho (Bổ sung cho tài sản mới)
                      </span>
                      {hasStockVoucherInfo(voucherValues) && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-semibold">
                          Đã ghi phiếu
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowVoucherSection((prev) => !prev)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-[11px] font-medium cursor-pointer"
                    >
                      {showVoucherSection ? (
                        <>
                          <span>Thu gọn</span>
                          <ChevronUp className="w-3.5 h-3.5" />
                        </>
                      ) : (
                        <>
                          <span>Ghi phiếu nhập / xuất kho</span>
                          <ChevronDown className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>
                  </div>

                  {showVoucherSection && (
                    <StockVoucherFieldsGrid
                      values={voucherValues}
                      onChange={setVoucherValues}
                      departmentName={
                        departments.find((d) => String(d.id) === formData.departmentId)?.name
                      }
                    />
                  )}
                </div>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Cấu hình chi tiết / Thông số máy</label>
                <textarea 
                  rows={3} 
                  placeholder="Mô tả cấu hình tổng quát (VD: Màn hình + Khối CPU) hoặc thông số máy xét nghiệm, công suất điều hòa..."
                  value={formData.specifications}
                  onChange={e => setFormData({ ...formData, specifications: e.target.value })}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
          </div>
          
          <div className="sticky bottom-3 z-20 flex flex-wrap items-center justify-end gap-2.5 px-5 py-3.5 bg-white/95 backdrop-blur-sm border border-slate-200/80 rounded-2xl shadow-md">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="px-4 py-2 border border-slate-200 rounded-md text-sm font-medium text-slate-700 hover:bg-slate-50 transition cursor-pointer"
            >
              Hủy bỏ
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => saveAsset('EXPORT_C30')}
              className="px-4 py-2 border border-emerald-300 bg-emerald-50 text-emerald-800 rounded-md text-sm font-semibold hover:bg-emerald-100 flex items-center gap-1.5 transition cursor-pointer disabled:opacity-70"
            >
              <Download className="w-4 h-4" /> Lưu &amp; Xuất C30-HD
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => saveAsset('EXPORT_C31')}
              className="px-4 py-2 border border-cyan-300 bg-cyan-50 text-cyan-800 rounded-md text-sm font-semibold hover:bg-cyan-100 flex items-center gap-1.5 transition cursor-pointer disabled:opacity-70"
            >
              <Download className="w-4 h-4" /> Lưu &amp; Xuất C31-HD
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 bg-blue-700 text-white rounded-md text-sm font-medium hover:bg-blue-800 shadow-xs flex items-center gap-2 transition cursor-pointer disabled:opacity-70"
            >
              <Save className="w-4 h-4" /> {loading ? 'Đang lưu...' : isEdit ? 'Lưu thay đổi' : 'Lưu (Chờ ký giấy)'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
