import React, { useState, useEffect, useMemo } from 'react';
import {
  ArrowLeft,
  Save,
  Download,
  Building2,
  Monitor,
  Stethoscope,
  Layers,
  ShieldCheck,
  AlertTriangle,
  Cpu,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  PackagePlus,
  Archive,
  CalendarClock,
  Award,
} from 'lucide-react';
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
  DEFAULT_WAREHOUSE_LOCATION,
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
const SITE2_LOCATION = 'Thôn Bàn Thạch, Hòa Vang, Đà Nẵng';

function cleanDeptLabel(name?: string | null): string {
  return (name || '').replace(/\s*\((?:Cơ sở|Cs)\s*[12]\)/gi, '').trim();
}

function getDefaultWarehouseName(unit: string): string {
  if (unit === 'CNTT') return 'Tổ CNTT (KHNV)';
  if (unit === 'DUOC') return 'Khoa Dược';
  return 'Phòng TCHC';
}

const DEFAULT_WAREHOUSE_SET = new Set(['Tổ CNTT (KHNV)', 'Khoa Dược', 'Phòng TCHC', '']);

function getWarehouseLocationForSite(location: string): string {
  return location === 'Cơ sở 2' ? SITE2_LOCATION : DEFAULT_WAREHOUSE_LOCATION;
}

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

  const isCntt = user?.role === 'MANAGER_CNTT';
  const isDuoc = user?.role === 'MANAGER_DUOC';
  const isTchc = user?.role === 'MANAGER_TCHC';
  const isAdmin = user?.role === 'ADMIN';

  const defaultRoleUnit = isCntt ? 'CNTT' : isTchc ? 'TCHC' : 'DUOC';
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);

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
    note: '',
    requiresPeriodicMaintenance: false,
    maintenanceCycleMonths: '6',
    requiresCalibration: false,
    calibrationCycleMonths: '12',
  });
  const [hwSpecs, setHwSpecs] = useState<ComputerHardwareSpecs>({});
  const [manualHardwareToggle, setManualHardwareToggle] = useState<boolean | null>(null);
  const [voucherValues, setVoucherValues] = useState<StockVoucherFormValues>(() => {
    const base = extractStockVoucherValues(null, {
      isCreate: !isEdit,
      creatorName: user?.fullName || '',
    });
    if (!isEdit) {
      const defWarehouse = getDefaultWarehouseName(defaultRoleUnit);
      return {
        ...base,
        receiptDate: todayIso,
        issueDate: todayIso,
        receiptWarehouse: defWarehouse,
        issueWarehouse: defWarehouse,
        receiptDocQty: '1',
        issueDocQty: '1',
      };
    }
    return base;
  });
  const [showVoucherSection, setShowVoucherSection] = useState<boolean>(() => !isEdit);

  const allowedCategories = categories.filter(c => {
    if (!user || user.role === 'ADMIN') return true;
    if (isCntt) return c.code === 'CNTT';
    if (isDuoc) return c.code === 'DUOC';
    if (isTchc) return c.code === 'TCHC' || c.code === 'TBVP_TOANHA';
    return true;
  });

  const currentDepartment = useMemo(
    () => departments.find((d) => String(d.id) === formData.departmentId),
    [departments, formData.departmentId]
  );
  const currentDeptCleanName = cleanDeptLabel(currentDepartment?.name);
  const isNewPurchaseMode = voucherValues.isNewAsset;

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
        let loadedDepts: Department[] = [];
        if (dRes.status === 'fulfilled' && Array.isArray(dRes.value)) {
          loadedDepts = dRes.value;
          if (isMounted) setDepartments(loadedDepts);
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
              note: assetData.note || '',
              requiresPeriodicMaintenance: Boolean(assetData.requiresPeriodicMaintenance),
              maintenanceCycleMonths: assetData.maintenanceCycleMonths
                ? String(assetData.maintenanceCycleMonths)
                : '6',
              requiresCalibration: Boolean(assetData.requiresCalibration),
              calibrationCycleMonths: assetData.calibrationCycleMonths
                ? String(assetData.calibrationCycleMonths)
                : '12',
            });
            const parsedHw = parseHardwareSpecs(assetData.hardwareSpecs);
            setHwSpecs(parsedHw);
            if (Object.keys(parsedHw).length > 0) {
              setManualHardwareToggle(true);
            }
            const extractedVouchers = extractStockVoucherValues(assetData, {
              creatorName: user?.fullName || '',
            });
            setVoucherValues(extractedVouchers);
            setShowVoucherSection(
              Boolean(assetData.isNewAsset || hasStockVoucherInfo(assetData))
            );
          } else {
            if (isMounted) setFetchError('Không tìm thấy dữ liệu thiết bị.');
          }
        } else {
          const targetCode = isCntt ? 'CNTT' : isTchc ? 'TCHC' : 'DUOC';
          const matchCat = loadedCats.find(c => c.code === targetCode) || loadedCats[0];
          const initDept =
            loadedDepts.find((d) => String(d.id) === '1') || loadedDepts[0];
          const initDeptName = cleanDeptLabel(initDept?.name);
          const initSite = initDept?.location || 'Cơ sở 1';
          const defWarehouse = getDefaultWarehouseName(targetCode);
          const defWhLoc = getWarehouseLocationForSite(initSite);

          if (isMounted) {
            setFormData(prev => ({
              ...prev,
              categoryId: matchCat ? matchCat.id.toString() : prev.categoryId,
              managingUnit: targetCode,
              departmentId: initDept ? String(initDept.id) : prev.departmentId,
              location: initSite,
            }));
            setVoucherValues((prev) => ({
              ...extractStockVoucherValues(null, {
                isCreate: true,
                creatorName: user?.fullName || '',
              }),
              receiptDate: prev.receiptDate || todayIso,
              issueDate: prev.issueDate || todayIso,
              receiptWarehouse: defWarehouse,
              issueWarehouse: defWarehouse,
              receiptWarehouseLocation: defWhLoc,
              issueWarehouseLocation: defWhLoc,
              receiverUnit: initDeptName || prev.receiverUnit,
              issueReason: initDeptName
                ? `Theo đề nghị của ${initDeptName} để phục vụ công tác chuyên môn.`
                : prev.issueReason,
              receiptDocQty: '1',
              issueDocQty: '1',
            }));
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
  }, [id, isEdit]);

  /** Switches between New Purchase (combined C30/C31 warehouse workflow) and Other/Legacy Asset entry. */
  const handleSelectEntryMode = (isNewPurchase: boolean) => {
    setShowVoucherSection(isNewPurchase);
    setVoucherValues((prev) => {
      if (!isNewPurchase) {
        return { ...prev, isNewAsset: false };
      }
      const defWh = getDefaultWarehouseName(formData.managingUnit);
      const defWhLoc = getWarehouseLocationForSite(formData.location);
      const autoReason = currentDeptCleanName
        ? `Theo đề nghị của ${currentDeptCleanName} để phục vụ công tác chuyên môn.`
        : '';
      return {
        ...prev,
        isNewAsset: true,
        receiptDate: prev.receiptDate || todayIso,
        issueDate: prev.issueDate || todayIso,
        receiptWarehouse: prev.receiptWarehouse || defWh,
        issueWarehouse: prev.issueWarehouse || defWh,
        receiptWarehouseLocation: prev.receiptWarehouseLocation || defWhLoc,
        issueWarehouseLocation: prev.issueWarehouseLocation || defWhLoc,
        receiverUnit: prev.receiverUnit || currentDeptCleanName,
        receiverName: prev.receiverName || formData.assignedTo.trim(),
        issueReason: prev.issueReason || autoReason,
        receiptDocQty: prev.receiptDocQty || formData.bookQuantity || '1',
        issueDocQty: prev.issueDocQty || formData.bookQuantity || '1',
      };
    });
  };

  /** Updates category, managing unit, and synced default warehouse name. */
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

    const nextDefaultWh = getDefaultWarehouseName(mUnit);
    setVoucherValues((prev) => ({
      ...prev,
      receiptWarehouse: DEFAULT_WAREHOUSE_SET.has(prev.receiptWarehouse) ? nextDefaultWh : prev.receiptWarehouse,
      issueWarehouse: DEFAULT_WAREHOUSE_SET.has(prev.issueWarehouse) ? nextDefaultWh : prev.issueWarehouse,
    }));
  };

  /** Updates department and auto-syncs C31 receiver department, site, and issue reason unless manually overridden. */
  const handleDepartmentChange = (deptIdStr: string) => {
    const prevDeptClean = currentDeptCleanName;
    const foundDept = departments.find((d) => String(d.id) === deptIdStr);
    const nextDeptClean = cleanDeptLabel(foundDept?.name);
    const nextLocation = foundDept?.location || formData.location;
    const nextWhLoc = getWarehouseLocationForSite(nextLocation);
    const prevWhLoc = getWarehouseLocationForSite(formData.location);

    setFormData((prev) => ({
      ...prev,
      departmentId: deptIdStr,
      location: nextLocation,
    }));

    setVoucherValues((prev) => {
      const prevAutoReason = prevDeptClean
        ? `Theo đề nghị của ${prevDeptClean} để phục vụ công tác chuyên môn.`
        : '';
      const nextAutoReason = nextDeptClean
        ? `Theo đề nghị của ${nextDeptClean} để phục vụ công tác chuyên môn.`
        : prev.issueReason;
      const syncUnit = !prev.receiverUnit.trim() || prev.receiverUnit.trim() === prevDeptClean;
      const syncReason = !prev.issueReason.trim() || prev.issueReason.trim() === prevAutoReason;
      const syncRecLoc = !prev.receiptWarehouseLocation.trim() || prev.receiptWarehouseLocation.trim() === prevWhLoc;
      const syncIssLoc = !prev.issueWarehouseLocation.trim() || prev.issueWarehouseLocation.trim() === prevWhLoc;

      return {
        ...prev,
        ...(syncUnit ? { receiverUnit: nextDeptClean } : {}),
        ...(syncReason ? { issueReason: nextAutoReason } : {}),
        ...(syncRecLoc ? { receiptWarehouseLocation: nextWhLoc } : {}),
        ...(syncIssLoc ? { issueWarehouseLocation: nextWhLoc } : {}),
      };
    });
  };

  /** Syncs assignedTo into C31 receiverName when still linked cleanly. */
  const handleAssigneeChange = (nextAssignee: string) => {
    const prevAssignee = formData.assignedTo.trim();
    setFormData((prev) => ({ ...prev, assignedTo: nextAssignee }));
    setVoucherValues((prev) => {
      const shouldSync = !prev.receiverName.trim() || prev.receiverName.trim() === prevAssignee;
      return shouldSync ? { ...prev, receiverName: nextAssignee } : prev;
    });
  };

  /** Syncs bookQuantity into C30/C31 document quantities unless customized. */
  const handleQuantityChange = (nextQty: string) => {
    const prevQty = formData.bookQuantity;
    setFormData((prev) => ({ ...prev, bookQuantity: nextQty }));
    setVoucherValues((prev) => ({
      ...prev,
      ...(!prev.receiptDocQty || prev.receiptDocQty === prevQty ? { receiptDocQty: nextQty } : {}),
      ...(!prev.issueDocQty || prev.issueDocQty === prevQty ? { issueDocQty: nextQty } : {}),
    }));
  };

  /** Syncs procurement decision number into C30 receipt basis when linked. */
  const handleDecisionChange = (nextDecision: string) => {
    const prevDecision = formData.decisionNumber.trim();
    const prevAutoBasis = prevDecision ? `Theo ${prevDecision} và Biên bản bàn giao hàng hoá` : '';
    setFormData((prev) => ({ ...prev, decisionNumber: nextDecision }));
    setVoucherValues((prev) => {
      const shouldSync = !prev.receiptBasis.trim() || prev.receiptBasis.trim() === prevAutoBasis;
      const nextBasis = nextDecision.trim()
        ? `Theo ${nextDecision.trim()} và Biên bản bàn giao hàng hoá`
        : '';
      return shouldSync ? { ...prev, receiptBasis: nextBasis } : prev;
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
      const normalizedVouchers = serializeStockVoucherPayload(voucherValues);
      if (isNewPurchaseMode) {
        if (normalizedVouchers.receiptDocQty === null) normalizedVouchers.receiptDocQty = qtyNum;
        if (normalizedVouchers.issueDocQty === null) normalizedVouchers.issueDocQty = qtyNum;
      }

      const payload = {
        ...formData,
        hardwareSpecs: serializeHardwareSpecs(hwSpecs),
        ...normalizedVouchers,
        assetGroup: formData.managingUnit === 'TCHC' && formData.assetGroup ? formData.assetGroup : null,
        floor: formData.floor || null,
        requiresPeriodicMaintenance: Boolean(formData.requiresPeriodicMaintenance),
        maintenanceCycleMonths: formData.requiresPeriodicMaintenance
          ? (parseInt(formData.maintenanceCycleMonths, 10) || 6)
          : null,
        requiresCalibration: Boolean(formData.requiresCalibration),
        calibrationCycleMonths: formData.requiresCalibration
          ? (parseInt(formData.calibrationCycleMonths, 10) || 12)
          : null,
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
          : isNewPurchaseMode
          ? 'Đã lưu tài sản mới mua (Chờ ký giấy C30/C31 trước khi Nhập kho chính thức)!'
          : 'Thêm mới thiết bị thành công!'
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

  const parsedQty = Math.max(1, parseInt(formData.bookQuantity, 10) || 1);
  const parsedPrice = parseFloat(formData.originalPrice || '0') || 0;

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
            Kết hợp hồ sơ tài sản với <strong className="font-medium text-emerald-700">Phiếu nhập kho (C30-HD)</strong> &amp;{' '}
            <strong className="font-medium text-cyan-700">Phiếu xuất kho (C31-HD)</strong> cho tài sản mới mua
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

          {/* LOẠI HÌNH NHẬP: TÀI SẢN MỚI MUA VS LOẠI TÀI SẢN KHÁC */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-700 uppercase">
              Hình thức nhập tài sản (*)
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div
                role="button"
                tabIndex={0}
                onClick={() => handleSelectEntryMode(true)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleSelectEntryMode(true);
                  }
                }}
                className={`p-3.5 rounded-xl border-2 cursor-pointer transition flex items-start gap-3 ${
                  isNewPurchaseMode
                    ? 'border-emerald-600 bg-emerald-50/65 shadow-xs'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div className={`p-2 rounded-lg shrink-0 ${isNewPurchaseMode ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
                  <PackagePlus className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-bold text-slate-900">Tài sản mới mua</span>
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                      Kèm C30-HD &amp; C31-HD
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                    Kết hợp luôn Phiếu nhập kho &amp; Phiếu xuất kho để xuất mẫu Excel đi ký giấy rồi xác nhận Nhập kho chính thức.
                  </p>
                </div>
              </div>

              <div
                role="button"
                tabIndex={0}
                onClick={() => handleSelectEntryMode(false)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleSelectEntryMode(false);
                  }
                }}
                className={`p-3.5 rounded-xl border-2 cursor-pointer transition flex items-start gap-3 ${
                  !isNewPurchaseMode
                    ? 'border-blue-600 bg-blue-50/60 shadow-xs'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div className={`p-2 rounded-lg shrink-0 ${!isNewPurchaseMode ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-600'}`}>
                  <Archive className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-bold text-slate-900">Loại tài sản khác</span>
                    <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-700">
                      Hiện có / Bổ sung / Cũ
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                    Ghi nhận thiết bị đã có từ trước, bổ sung kiểm kê hoặc tài sản điều chuyển không cần lập phiếu kho mới.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* SECTION 1: PHÂN LOẠI & ĐỊNH DANH */}
          <div className="space-y-4 pt-3 border-t border-slate-100">
            <h3 className="font-heading text-xs font-semibold text-slate-900 border-b border-slate-100 pb-2 uppercase tracking-wider flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-blue-700 text-white flex items-center justify-center text-[10px]">1</span>
              Định danh, Phân loại &amp; Khoa sử dụng / tiếp nhận
            </h3>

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

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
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
                placeholder="Ví dụ: Máy scan HP ScanJet Pro 2000 s2, Bộ máy vi tính Dell Optiplex..."
                value={formData.name}
                onChange={e => setFormData({ ...formData, name: e.target.value })}
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 font-medium"
              />
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1 flex items-center justify-between gap-2">
                  <span>Khoa / Phòng sử dụng (*)</span>
                  {isNewPurchaseMode && (
                    <span className="text-[10px] font-normal text-cyan-700 lowercase">(đồng bộ sang BP nhận C31)</span>
                  )}
                </label>
                <select 
                  required
                  value={formData.departmentId}
                  onChange={e => handleDepartmentChange(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 bg-white font-medium"
                >
                  {departments.map(d => (
                    <option key={d.id} value={d.id}>
                      {d.code} - {cleanDeptLabel(d.name)}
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
                  <option value="CHO_PHAN_BO">Chờ phân bổ (chờ ký phiếu nhập/xuất kho)</option>
                  <option value="DANG_SU_DUNG">Đang sử dụng</option>
                  <option value="BAO_TRI">Bảo trì / Sửa chữa</option>
                  <option value="HONG">Hỏng / Đề nghị sửa</option>
                  <option value="CHO_THANH_LY">Chờ thanh lý</option>
                  <option value="KHONG_SU_DUNG">Không sử dụng</option>
                </select>
              </div>
            </div>
          </div>

          {/* SECTION 2: VỊ TRÍ, NGƯỜI NHẬN & GIÁ TRỊ / SỐ LƯỢNG DÙNG CHUNG */}
          <div className="space-y-4 pt-4 border-t border-slate-100">
            <h3 className="text-xs font-bold text-slate-900 border-b border-slate-100 pb-2 uppercase tracking-wider flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center text-[10px]">2</span>
              Vị trí, Người phụ trách / nhận &amp; Số lượng – Đơn giá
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

              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1 flex items-center justify-between gap-2">
                  <span>Cán bộ phụ trách / Người nhận hàng</span>
                  {isNewPurchaseMode && (
                    <span className="text-[10px] font-normal text-cyan-700 lowercase">(đồng bộ sang Người nhận C31)</span>
                  )}
                </label>
                <input 
                  type="text" 
                  placeholder="Họ tên cán bộ sử dụng / nhận bàn giao..."
                  value={formData.assignedTo}
                  onChange={e => handleAssigneeChange(e.target.value)}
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
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Đơn vị tính (D)</label>
                <input
                  type="text"
                  placeholder="Cái, Bộ, Máy..."
                  value={voucherValues.unitOfMeasure}
                  onChange={e => setVoucherValues((prev) => ({ ...prev, unitOfMeasure: e.target.value }))}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Số lượng (Sổ &amp; Chứng từ)</label>
                <input
                  type="number"
                  min={1}
                  placeholder="1"
                  value={formData.bookQuantity}
                  onChange={e => handleQuantityChange(e.target.value)}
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
                {parsedPrice > 0 && (
                  <p className="mt-1 text-[11px] font-medium text-emerald-700">
                    Thành tiền ({parsedQty} {voucherValues.unitOfMeasure || 'Cái'}): {(parsedPrice * parsedQty).toLocaleString('vi-VN')} đ
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* SECTION 3: KẾT HỢP PHIẾU NHẬP KHO (C30-HD) & PHIẾU XUẤT KHO (C31-HD) */}
          <div className="space-y-3 pt-4 border-t border-slate-100">
            <div className={`rounded-2xl border transition-colors ${showVoucherSection ? 'border-emerald-200 bg-emerald-50/35 p-4 space-y-3' : 'border-slate-200 bg-slate-50/60 px-4 py-2.5'}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center text-[10px] font-bold">3</span>
                  <ClipboardList className="w-4 h-4 text-emerald-700" />
                  <span className="text-xs font-bold uppercase tracking-wide text-slate-900">
                    Phiếu nhập kho (C30-HD) &amp; Phiếu xuất kho (C31-HD)
                  </span>
                  {isNewPurchaseMode ? (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-semibold">
                      Đang bật cho Tài sản mới mua
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full bg-slate-200/80 text-slate-600 text-[10px] font-medium">
                      Tùy chọn (Loại tài sản khác)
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
                      <span>Mở phiếu nhập / xuất kho</span>
                      <ChevronDown className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              </div>

              {showVoucherSection && (
                <StockVoucherFieldsGrid
                  values={voucherValues}
                  onChange={setVoucherValues}
                  departmentName={currentDeptCleanName}
                  unifiedAssetForm
                  linkedSummary={{
                    qty: formData.bookQuantity,
                    price: formData.originalPrice,
                    departmentName: currentDeptCleanName,
                    assignee: formData.assignedTo,
                  }}
                />
              )}
            </div>
          </div>

          {/* SECTION 4: THÔNG SỐ KỸ THUẬT & CĂN CỨ MUA SẮM */}
          <div className="space-y-4 pt-4 border-t border-slate-100">
            <h3 className="text-xs font-bold text-slate-900 border-b border-slate-100 pb-2 uppercase tracking-wider flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center text-[10px]">4</span>
              Thông số kỹ thuật, Căn cứ mua sắm &amp; Cấu hình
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
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1 flex items-center justify-between gap-2">
                  <span>Quyết định số / Căn cứ mua sắm</span>
                  {isNewPurchaseMode && (
                    <span className="text-[10px] font-normal text-emerald-700 lowercase">(đồng bộ sang Căn cứ C30)</span>
                  )}
                </label>
                <input 
                  type="text" 
                  placeholder="Ví dụ: QĐ số 15/QĐ-SYT, QĐ số 28/QĐ-TTKSBT..."
                  value={formData.decisionNumber}
                  onChange={e => handleDecisionChange(e.target.value)}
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
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Cấu hình chi tiết / Thông số máy</label>
                <textarea 
                  rows={3} 
                  placeholder="Mô tả cấu hình tổng quát (VD: Màn hình + Khối CPU) hoặc thông số máy xét nghiệm, công suất điều hòa..."
                  value={formData.specifications}
                  onChange={e => setFormData({ ...formData, specifications: e.target.value })}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                <div className={`p-3.5 rounded-2xl border transition-colors ${formData.requiresPeriodicMaintenance ? 'border-emerald-300 bg-emerald-50/50' : 'border-slate-200 bg-slate-50/60'}`}>
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(formData.requiresPeriodicMaintenance)}
                      onChange={e => setFormData({ ...formData, requiresPeriodicMaintenance: e.target.checked })}
                      className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                        <CalendarClock className="w-3.5 h-3.5 text-emerald-700" />
                        <span>Cần Bảo trì định kỳ</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Thiết bị cần lập kế hoạch bảo dưỡng định kỳ (Server, UPS, Điều hòa, PCCC, Máy XN...)
                      </p>
                    </div>
                  </label>
                  {formData.requiresPeriodicMaintenance && (
                    <div className="mt-2.5 pl-6 flex items-center gap-2">
                      <span className="text-[11px] font-semibold text-emerald-900">Chu kỳ:</span>
                      <select
                        value={formData.maintenanceCycleMonths}
                        onChange={e => setFormData({ ...formData, maintenanceCycleMonths: e.target.value })}
                        className="px-2.5 py-1 border border-emerald-300 rounded-lg text-xs font-semibold bg-white text-emerald-900"
                      >
                        <option value="3">3 tháng / lần</option>
                        <option value="6">6 tháng / lần</option>
                        <option value="12">12 tháng / lần</option>
                      </select>
                    </div>
                  )}
                </div>

                <div className={`p-3.5 rounded-2xl border transition-colors ${formData.requiresCalibration ? 'border-blue-300 bg-blue-50/50' : 'border-slate-200 bg-slate-50/60'}`}>
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(formData.requiresCalibration)}
                      onChange={e => setFormData({ ...formData, requiresCalibration: e.target.checked })}
                      className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                        <Award className="w-3.5 h-3.5 text-blue-700" />
                        <span>Cần Hiệu chuẩn / Kiểm định</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Thiết bị bắt buộc hiệu chuẩn ISO 17025, thử nghiệm ATSH hoặc kiểm định an toàn
                      </p>
                    </div>
                  </label>
                  {formData.requiresCalibration && (
                    <div className="mt-2.5 pl-6 flex items-center gap-2">
                      <span className="text-[11px] font-semibold text-blue-900">Chu kỳ:</span>
                      <select
                        value={formData.calibrationCycleMonths}
                        onChange={e => setFormData({ ...formData, calibrationCycleMonths: e.target.value })}
                        className="px-2.5 py-1 border border-blue-300 rounded-lg text-xs font-semibold bg-white text-blue-900"
                      >
                        <option value="6">6 tháng / lần</option>
                        <option value="12">12 tháng / lần</option>
                        <option value="24">24 tháng / lần</option>
                      </select>
                    </div>
                  )}
                </div>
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
            {isNewPurchaseMode && (
              <>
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
              </>
            )}
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 bg-blue-700 text-white rounded-md text-sm font-medium hover:bg-blue-800 shadow-xs flex items-center gap-2 transition cursor-pointer disabled:opacity-70"
            >
              <Save className="w-4 h-4" />{' '}
              {loading
                ? 'Đang lưu...'
                : isEdit
                ? 'Lưu thay đổi'
                : isNewPurchaseMode
                ? 'Lưu (Chờ ký giấy)'
                : 'Lưu tài sản'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
