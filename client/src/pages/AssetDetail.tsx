import React, { useState, useEffect } from 'react';
import { ArrowLeft, Edit, Download, Printer, QrCode, Wrench, ArrowRightLeft, Award, TrendingDown, CheckCircle2, CalendarClock } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { apiGet } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { TCHC_GROUP_META } from '../types';
import StatusBadge from '../components/ui/StatusBadge';
import HardwareSpecsGrid from '../components/HardwareSpecsGrid';
import StockVoucherDisplayGrid from '../components/StockVoucherDisplayGrid';
import { formatHardwareSpecsSummary, hasHardwareSpecs } from '../utils/hardwareSpecs';
import { hasStockVoucherInfo } from '../utils/stockVoucher';
import { getRepairCategoryMeta, getRepairSourceMeta } from '../utils/repairMeta';

export default function AssetDetail() {
  const { user } = useAuth();
  const canManage = ['ADMIN', 'MANAGER_DUOC', 'MANAGER_CNTT', 'MANAGER_TCHC'].includes(
    user?.role || ''
  );
  const params = useParams();
  const identifier = params.id || params.assetCode;
  const navigate = useNavigate();
  const [asset, setAsset] = useState<any>(null);
  const [qrCodeImg, setQrCodeImg] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'info' | 'transfers' | 'maintenance' | 'depreciation' | 'calibrations'>('info');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchDetail = async () => {
      if (!identifier) return;
      setLoading(true);
      try {
        let aData: any = null;
        if (!isNaN(Number(identifier))) {
          aData = await apiGet(`/assets/${identifier}`);
        } else {
          aData = await apiGet(`/assets/by-qr/${encodeURIComponent(identifier)}`);
        }

        if (aData) {
          setAsset(aData);
          if (aData.id) {
            const qRes = await apiGet(`/assets/${aData.id}/qr`).catch(() => null);
            if (qRes?.qrCode) setQrCodeImg(qRes.qrCode);
          }
        }
      } catch (e) {
        console.error('Error fetching asset detail:', e);
      } finally {
        setLoading(false);
      }
    };

    fetchDetail();
  }, [identifier]);

  const handlePrintQR = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow || !asset) return;
    const logoUrl = `${window.location.origin}/cdc-logo.png`;
    printWindow.document.write(`
      <html>
        <head>
          <title>Mã QR - ${asset.assetCode}</title>
          <style>
            body { font-family: sans-serif; text-align: center; padding: 20px; }
            .label { border: 2px solid #024383; padding: 15px; width: 270px; margin: 0 auto; border-radius: 12px; }
            .brand { display: flex; align-items: center; justify-content: center; gap: 8px; margin-bottom: 6px; }
            .brand img { width: 28px; height: 28px; border-radius: 6px; object-fit: contain; }
            .title { font-size: 13px; font-weight: bold; text-transform: uppercase; color: #024383; }
            .code { font-size: 16px; font-weight: bold; margin-top: 5px; font-family: monospace; }
            .name { font-size: 12px; color: #0f172a; font-weight: 600; margin-top: 3px; }
            .dept { font-size: 11px; color: #475569; margin-top: 3px; }
            .qr { width: 150px; height: 150px; margin: 5px auto; display: block; }
          </style>
        </head>
        <body>
          <div class="label">
            <div class="brand">
              <img src="${logoUrl}" alt="CDC Đà Nẵng" />
              <div class="title">CDC ĐÀ NẴNG</div>
            </div>
            <img class="qr" src="${qrCodeImg}" />
            <div class="code">${asset.assetCode}</div>
            <div class="name">${asset.name}</div>
            <div class="dept">${[asset.department?.name, asset.floor, asset.locationDetail, asset.location || 'Cơ sở 1'].filter(Boolean).join(' · ')}</div>
          </div>
          <script>window.onload=()=>setTimeout(()=>window.print(),250);</script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  if (loading) {
    return <div className="p-12 text-center text-slate-400">Đang tải thông tin thiết bị...</div>;
  }

  if (!asset) {
    return (
      <div className="p-12 text-center text-slate-500">
        <p>Không tìm thấy thiết bị yêu cầu.</p>
        <button onClick={() => navigate('/assets')} className="mt-4 px-4 py-2 bg-blue-600 text-white rounded-md text-sm">
          Quay lại danh sách
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate(-1)} className="p-2 hover:bg-slate-100 rounded-md text-slate-500 cursor-pointer">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs text-blue-700 font-medium bg-blue-50 border border-blue-200/80 px-2 py-0.5 rounded-lg">
                {asset.assetCode}
              </span>
              {asset.oldAssetCode && (
                <span className="font-mono text-[11px] bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded-lg">
                  Mã TS cũ: {asset.oldAssetCode}
                </span>
              )}
              {asset.assetGroup && TCHC_GROUP_META[asset.assetGroup] && (
                <span
                  className={`px-2 py-0.5 rounded-lg text-xs font-medium border ${TCHC_GROUP_META[asset.assetGroup].badgeClass}`}
                >
                  {TCHC_GROUP_META[asset.assetGroup].label}
                </span>
              )}
              {asset.floor && (
                <span className="px-2 py-0.5 rounded-lg text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
                  {asset.floor}
                </span>
              )}
              <StatusBadge status={asset.status} compact />
            </div>
            <h1 className="font-heading text-xl sm:text-2xl font-semibold text-slate-900 mt-1">
              {asset.name}
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => navigate(`/maintenance?assetId=${asset.id}`)}
            className="px-3 py-2 bg-amber-50/80 border border-amber-200 rounded-md text-xs font-medium text-amber-800 hover:bg-amber-100/80 flex items-center gap-1.5 cursor-pointer transition"
          >
            <Wrench className="w-3.5 h-3.5" /> Báo hỏng
          </button>
          <button
            type="button"
            onClick={() => navigate(`/transfers?assetId=${asset.id}`)}
            className="px-3 py-2 bg-white border border-slate-200 rounded-md text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer transition"
          >
            <ArrowRightLeft className="w-3.5 h-3.5 text-slate-500" /> Điều chuyển
          </button>
          <button
            type="button"
            onClick={handlePrintQR}
            className="px-3 py-2 bg-white border border-slate-200 rounded-md text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer transition"
          >
            <Printer className="w-3.5 h-3.5 text-blue-700" /> In nhãn QR
          </button>
          <button
            type="button"
            onClick={() => navigate(`/assets/${asset.id}/edit`)}
            className="px-3.5 py-2 bg-blue-700 text-white rounded-md text-xs font-medium hover:bg-blue-800 flex items-center gap-1.5 shadow-xs transition cursor-pointer"
          >
            <Edit className="w-3.5 h-3.5" /> Sửa thông tin
          </button>
        </div>
      </div>

      {/* Main Card */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
        {/* Navigation Tabs */}
        <div className="border-b border-slate-200 bg-slate-50/50">
          <nav className="flex overflow-x-auto text-xs sm:text-sm">
            {[
              { key: 'info', label: 'Thông tin chung', icon: Award },
              { key: 'transfers', label: `Lịch sử điều chuyển (${asset.transfers?.length || 0})`, icon: ArrowRightLeft },
              { key: 'maintenance', label: `Báo hỏng & Sửa chữa (${asset.maintenanceRequests?.length || 0})`, icon: Wrench },
              { key: 'calibrations', label: `Hiệu chuẩn TBYT (${asset.calibrations?.length || 0})`, icon: CheckCircle2 },
              { key: 'depreciation', label: 'Khấu hao tài sản', icon: TrendingDown },
            ].map(tab => {
              const Icon = tab.icon;
              return (
                <button 
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key as any)}
                  className={`flex items-center gap-2 whitespace-nowrap py-3.5 px-5 font-semibold border-b-2 transition cursor-pointer ${
                    activeTab === tab.key 
                      ? 'border-blue-600 text-blue-600 bg-white' 
                      : 'border-transparent text-slate-500 hover:text-slate-700'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-6">
          {/* TAB 1: THÔNG TIN CHUNG */}
          {activeTab === 'info' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              <div className="md:col-span-2 space-y-6">
                <div>
                  <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3">Định danh & Phân loại</h3>
                  <div className="grid grid-cols-2 gap-y-4 gap-x-6 text-sm">
                    <div>
                      <div className="text-xs text-slate-500">Mã thiết bị (mới)</div>
                      <div className="font-bold text-slate-900">{asset.assetCode}</div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Mã tài sản cũ</div>
                      <div className="font-bold text-amber-700">{asset.oldAssetCode || '—'}</div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Danh mục</div>
                      <div className="font-medium text-slate-800">{asset.category?.name || 'Trang thiết bị'}</div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Năm đưa vào sử dụng</div>
                      <div className="font-medium text-slate-800">{asset.yearInUse || 'Chưa cập nhật'}</div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Trạng thái hiện tại</div>
                      <div className="mt-1">
                        <StatusBadge status={asset.status} />
                      </div>
                    </div>
                  </div>
                </div>
                
                <div className="border-t border-slate-100 pt-5">
                  <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3">Vị trí & Đơn vị quản lý</h3>
                  <div className="grid grid-cols-2 gap-y-4 gap-x-6 text-sm">
                    <div>
                      <div className="text-xs text-slate-500">Khoa / Phòng quản lý</div>
                      <div className="font-bold text-slate-900">{asset.department?.name} ({asset.department?.code})</div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Cơ sở</div>
                      <div className="font-medium text-slate-800">{asset.location || 'Cơ sở 1'}</div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Nơi sử dụng cụ thể</div>
                      <div className="font-medium text-slate-800">{asset.locationDetail || 'Theo sự phân công của khoa'}</div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Người được giao phụ trách</div>
                      <div className="font-medium text-slate-800">{asset.assignedTo || 'Chưa giao cá nhân'}</div>
                    </div>
                  </div>
                </div>

                <div className="border-t border-slate-100 pt-5">
                  <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3">Thông số & Nguyên giá & Nguồn kinh phí</h3>
                  <div className="grid grid-cols-2 gap-y-4 gap-x-6 text-sm">
                    <div>
                      <div className="text-xs text-slate-500">Hãng sản xuất / Xuất xứ</div>
                      <div className="font-medium text-slate-800">{asset.manufacturer || '-'} {asset.countryOfOrigin ? `(${asset.countryOfOrigin})` : ''}</div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Nguyên giá &amp; Số lượng</div>
                      <div className="font-bold text-blue-600">
                        {asset.originalPrice ? Number(asset.originalPrice).toLocaleString('vi-VN') + ' đ' : 'Chưa có giá'}
                        <span className="ml-2 text-xs font-medium text-slate-600">
                          × {asset.actualQuantity ?? asset.bookQuantity ?? 1} {asset.unitOfMeasure || 'Cái'}
                        </span>
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Nguồn kinh phí hình thành</div>
                      <div className="font-medium text-slate-800">{asset.fundingSource || asset.source || 'Nguồn ngân sách nhà nước cấp'}</div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Quyết định số / Căn cứ mua sắm</div>
                      <div className="font-medium text-slate-800">{asset.decisionNumber || 'QĐ số 05/QĐ-TTKSBT'}</div>
                    </div>
                    <div className="col-span-2">
                      <div className="text-xs text-slate-500">Cấu hình / Thông số kỹ thuật / Ghi chú</div>
                      <div className="mt-1 p-3 bg-slate-50 rounded-xl text-slate-700 text-xs leading-relaxed space-y-2.5">
                        <HardwareSpecsGrid hardwareSpecs={asset.hardwareSpecs} />
                        {(() => {
                          const hwSummary = formatHardwareSpecsSummary(asset.hardwareSpecs);
                          const specText =
                            asset.specifications && asset.specifications.trim() !== hwSummary
                              ? asset.specifications
                              : '';
                          const fallbackText =
                            specText ||
                            asset.note ||
                            (!hasHardwareSpecs(asset.hardwareSpecs) ? 'Không có ghi chú thêm' : '');
                          return fallbackText ? <div>{fallbackText}</div> : null;
                        })()}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="border-t border-slate-100 pt-5 space-y-2.5">
                  <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                    Chế độ Bảo trì định kỳ &amp; Hiệu chuẩn / Kiểm định
                  </h3>
                  <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                    <div className="flex flex-wrap items-center gap-2">
                      {asset.requiresPeriodicMaintenance ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold">
                          <CalendarClock className="w-3.5 h-3.5" />
                          <span>Cần Bảo trì định kỳ · {asset.maintenanceCycleMonths || 6} tháng/lần</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-white text-slate-500 border border-slate-200 text-xs">
                          Không gắn cờ Bảo trì định kỳ
                        </span>
                      )}
                      {asset.requiresCalibration ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-100 text-blue-800 border border-blue-200 text-xs font-semibold">
                          <Award className="w-3.5 h-3.5" />
                          <span>Cần Hiệu chuẩn / KĐ · {asset.calibrationCycleMonths || 12} tháng/lần</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-white text-slate-500 border border-slate-200 text-xs">
                          Không gắn cờ Hiệu chuẩn / KĐ
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => navigate(`/planned-maintenance?assetId=${asset.id}`)}
                        className="px-2.5 py-1 rounded-md border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-semibold cursor-pointer transition"
                      >
                        Lập lịch bảo trì
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate(`/calibration?assetId=${asset.id}`)}
                        className="px-2.5 py-1 rounded-md border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 text-[11px] font-semibold cursor-pointer transition"
                      >
                        Tạo phiếu HC / KĐ
                      </button>
                    </div>
                  </div>
                </div>

                <div className="border-t border-slate-100 pt-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                      Phiếu nhập kho &amp; Phiếu xuất kho
                    </h3>
                    <button
                      type="button"
                      onClick={() => navigate(`/assets/${asset.id}/edit`)}
                      className="px-2.5 py-1 rounded-md border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100/70 text-emerald-800 text-[11px] font-medium cursor-pointer transition"
                    >
                      {hasStockVoucherInfo(asset) ? 'Sửa phiếu kho' : 'Ghi bổ sung'}
                    </button>
                  </div>
                  <div className="p-3 bg-emerald-50/35 border border-emerald-200/70 rounded-xl">
                    <StockVoucherDisplayGrid
                      asset={asset}
                      assetId={asset.id}
                      canManage={canManage}
                      onConfirmed={(updated) => setAsset(updated)}
                    />
                  </div>
                </div>
              </div>
              
              {/* QR Code Section */}
              <div className="flex flex-col items-center justify-start">
                <div className="w-full bg-slate-50 p-5 rounded-2xl border border-slate-200/80 flex flex-col items-center text-center">
                  <div className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">Mã QR Thiết Bị</div>
                  
                  <div className="w-44 h-44 bg-white border border-slate-300 p-2.5 rounded-xl flex items-center justify-center mb-3 shadow-inner">
                    {qrCodeImg ? (
                      <img src={qrCodeImg} alt={`QR ${asset.assetCode}`} className="w-full h-full object-contain" />
                    ) : (
                      <div className="text-xs text-slate-400 flex flex-col items-center">
                        <QrCode className="w-10 h-10 text-slate-300 mb-1" />
                        Đang tạo QR...
                      </div>
                    )}
                  </div>

                  <div className="font-bold text-sm text-slate-900">{asset.assetCode}</div>
                  <div className="text-xs text-slate-500 mb-4 line-clamp-1">{asset.name}</div>

                  <button 
                    onClick={handlePrintQR}
                    className="w-full py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 shadow transition cursor-pointer mb-2"
                  >
                    <Printer className="w-3.5 h-3.5" /> In nhãn dán thiết bị
                  </button>

                  <a 
                    href={qrCodeImg || '#'}
                    download={`QR_${asset.assetCode}.png`}
                    className="w-full py-2 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> Tải file ảnh QR
                  </a>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: LỊCH SỬ ĐIỀU CHUYỂN */}
          {activeTab === 'transfers' && (
            <div className="space-y-4">
              {(!asset.transfers || asset.transfers.length === 0) ? (
                <div className="text-center py-10 text-slate-400 text-sm">Chưa có lịch sử điều chuyển cho thiết bị này.</div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {asset.transfers.map((t: any) => (
                    <div key={t.id} className="py-3 flex items-center justify-between text-sm">
                      <div>
                        <div className="font-semibold text-slate-800">
                          Từ <span className="text-blue-600">{t.fromDepartment?.name}</span> &rarr; Đến <span className="text-emerald-600">{t.toDepartment?.name}</span>
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">Lý do: {t.reason || 'Điều chuyển công tác'}</div>
                      </div>
                      <div className="text-right">
                        <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">{t.status}</span>
                        <div className="text-[11px] text-slate-400 mt-0.5">{new Date(t.transferDate).toLocaleDateString('vi-VN')}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: BÁO HỎNG & SỬA CHỮA */}
          {activeTab === 'maintenance' && (
            <div className="space-y-4">
              {(!asset.maintenanceRequests || asset.maintenanceRequests.length === 0) ? (
                <div className="text-center py-10 text-slate-400 text-sm">Thiết bị chưa có yêu cầu sửa chữa nào.</div>
              ) : (
                <div className="space-y-4">
                  {asset.maintenanceRequests.map((m: any) => {
                    const srcMeta = getRepairSourceMeta(m.repairSource);
                    const catMeta = getRepairCategoryMeta(m.repairCategory, m.issueType);
                    return (
                    <div key={m.id} className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-sm text-slate-900">{m.issueDescription}</span>
                            <span className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${srcMeta.badgeClass}`}>
                              {srcMeta.label}
                              {m.repairSource === 'THEO_HOP_DONG' && m.contractNumber ? ` · HĐ: ${m.contractNumber}` : ''}
                            </span>
                            <span className={`px-2 py-0.5 rounded-md border text-[11px] font-medium ${catMeta.badgeClass}`}>
                              {catMeta.label}
                            </span>
                            {m.issueType === 'SOFTWARE' && !m.repairCategory && (
                              <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-semibold">
                                💻 Lỗi phần mềm
                              </span>
                            )}
                          </div>
                          {m.ultraViewId && (
                            <div className="mt-1.5 inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-xs font-mono font-semibold text-blue-800">
                              <span>UltraViewer ID: {m.ultraViewId}</span>
                              {m.ultraViewPass && <span>| MK: {m.ultraViewPass}</span>}
                            </div>
                          )}
                          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-1">
                            <span>Người đề nghị: <strong className="text-slate-800">{m.requestedBy}</strong> {m.contactPhone ? `(${m.contactPhone})` : ''}</span>
                            <span>•</span>
                            <span>Ngày báo: <strong>{new Date(m.requestDate).toLocaleDateString('vi-VN')}</strong></span>
                            {m.managingUnit && (
                              <>
                                <span>•</span>
                                <span>Đơn vị nhận: <strong className="text-blue-700">{m.managingUnit === 'DUOC' ? 'Khoa Dược' : m.managingUnit === 'CNTT' ? 'Tổ CNTT' : 'Phòng TCHC'}</strong></span>
                              </>
                            )}
                          </div>
                          {(() => {
                            try {
                              const urls = m.attachments ? JSON.parse(m.attachments) : [];
                              if (!Array.isArray(urls) || urls.length === 0) return null;
                              return (
                                <div className="mt-2 flex flex-wrap gap-2">
                                  {urls.map((url: string, idx: number) => (
                                    <a
                                      key={idx}
                                      href={url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="w-24 h-16 rounded-lg overflow-hidden border border-slate-200 bg-white hover:opacity-90"
                                      title="Bấm để xem ảnh phóng to"
                                    >
                                      <img src={url} alt={`Ảnh sự cố ${idx + 1}`} className="w-full h-full object-cover" />
                                    </a>
                                  ))}
                                </div>
                              );
                            } catch {
                              return null;
                            }
                          })()}
                        </div>
                        <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                          m.status === 'COMPLETED' ? 'bg-emerald-100 text-emerald-800' :
                          m.status === 'IN_PROGRESS' ? 'bg-blue-100 text-blue-800' :
                          m.status === 'REJECTED' ? 'bg-red-100 text-red-800' :
                          'bg-amber-100 text-amber-800'
                        }`}>
                          {m.status === 'COMPLETED' ? 'Đã hoàn thành' :
                           m.status === 'IN_PROGRESS' ? 'Đang xử lý' :
                           m.status === 'REJECTED' ? 'Từ chối' : 'Chờ tiếp nhận'}
                        </span>
                      </div>

                      {/* Processing Details */}
                      {(m.technicianName || m.repairNote || m.repairCost || m.repairVendor) && (
                        <div className="bg-white p-3.5 rounded-xl border border-slate-200 text-xs space-y-1.5 text-slate-700">
                          {m.technicianName && (
                            <div><strong>Cán bộ kỹ thuật xử lý:</strong> <span className="font-semibold text-slate-900">{m.technicianName}</span></div>
                          )}
                          {m.repairVendor && (
                            <div><strong>Đơn vị / Nhà cung cấp sửa:</strong> {m.repairVendor}</div>
                          )}
                          {m.repairCost ? (
                            <div><strong>Kinh phí sửa chữa:</strong> <span className="font-bold text-purple-700 font-mono">{Number(m.repairCost).toLocaleString('vi-VN')} đ</span></div>
                          ) : null}
                          {m.repairNote && (
                            <div className="text-slate-800 bg-slate-50 p-2 rounded-lg mt-1">
                              <strong>Nội dung xử lý:</strong> {m.repairNote}
                            </div>
                          )}
                          {m.completedDate && (
                            <div className="text-[11px] text-emerald-700 font-medium pt-1">
                              ✓ Nghiệm thu hoàn thành ngày: {new Date(m.completedDate).toLocaleDateString('vi-VN')}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: HIỆU CHUẨN TBYT */}
          {activeTab === 'calibrations' && (
            <div className="space-y-4">
              {(!asset.calibrations || asset.calibrations.length === 0) ? (
                <div className="text-center py-10 text-slate-400 text-sm">Chưa có lịch sử kiểm định / hiệu chuẩn cho thiết bị này.</div>
              ) : (
                <div className="space-y-3">
                  {asset.calibrations.map((c: any) => (
                    <div key={c.id} className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-2">
                      <div className="flex items-start justify-between">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              c.serviceType === 'THU_NGHIEM' ? 'bg-purple-100 text-purple-800' :
                              c.serviceType === 'KIEM_DINH' ? 'bg-blue-100 text-blue-800' :
                              c.serviceType === 'KIEM_XA' ? 'bg-red-100 text-red-800' :
                              'bg-emerald-100 text-emerald-800'
                            }`}>
                              {c.serviceType === 'THU_NGHIEM' ? 'Thử nghiệm ATSH' :
                               c.serviceType === 'KIEM_DINH' ? 'Kiểm định TBYT' :
                               c.serviceType === 'KIEM_XA' ? 'Kiểm xạ X-quang' : 'Hiệu chuẩn'}
                            </span>
                            <span className="font-bold text-sm text-slate-900">{c.certificateNumber || 'Chứng nhận kiểm định'}</span>
                          </div>
                          <div className="text-xs text-slate-600 mt-1">
                            Đơn vị thực hiện: <strong className="text-slate-800">{c.vendor || 'TT SMETES'}</strong>
                            {c.cost ? ` • Kinh phí: ${Number(c.cost).toLocaleString('vi-VN')} đ` : ''}
                          </div>
                        </div>
                        <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${c.result === 'PASS' ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'}`}>
                          {c.deviceStatusAfter || (c.result === 'PASS' ? 'Đạt tiêu chuẩn ISO 17025' : 'Không đạt')}
                        </span>
                      </div>

                      <div className="text-xs text-slate-500 bg-white p-2.5 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span>Ngày thực hiện: <strong>{new Date(c.calibrationDate).toLocaleDateString('vi-VN')}</strong></span>
                          <span> • Hạn hiệu chuẩn tiếp: <strong className="text-blue-600">{c.nextCalibrationDate ? new Date(c.nextCalibrationDate).toLocaleDateString('vi-VN') : '12 tháng'}</strong></span>
                        </div>
                        {c.acceptanceMembers && (
                          <div className="text-[11px] text-slate-600">Nghiệm thu: {c.acceptanceMembers}</div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 5: KHẤU HAO */}
          {activeTab === 'depreciation' && (() => {
            const orig = Number(asset.originalPrice || 0);
            const curr = asset.currentValue !== undefined && asset.currentValue !== null ? Number(asset.currentValue) : null;
            const rate = Number(asset.depreciationRate || 10);
            const yearsUsed = asset.yearInUse ? Math.max(0, new Date().getFullYear() - Number(asset.yearInUse)) : 0;
            const usedPct =
              orig > 0 && curr !== null
                ? Math.min(100, Math.max(0, Math.round(((orig - curr) / orig) * 100)))
                : Math.min(100, Math.max(0, Math.round(yearsUsed * rate)));

            return (
              <div className="space-y-5 text-sm">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200/70">
                    <div className="text-xs text-slate-500">Nguyên giá</div>
                    <div className="font-heading text-lg font-semibold text-slate-900 tabular-nums mt-1">
                      {orig ? orig.toLocaleString('vi-VN') + ' đ' : '0 đ'}
                    </div>
                  </div>
                  <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200/70">
                    <div className="text-xs text-slate-500">Tỷ lệ hao mòn hàng năm</div>
                    <div className="font-heading text-lg font-semibold text-amber-700 tabular-nums mt-1">
                      {rate}% / năm
                    </div>
                  </div>
                  <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200/70">
                    <div className="text-xs text-slate-500">Giá trị còn lại ước tính</div>
                    <div className="font-heading text-lg font-semibold text-emerald-700 tabular-nums mt-1">
                      {curr !== null ? curr.toLocaleString('vi-VN') + ' đ' : 'Theo niên hạn'}
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-2xl border border-slate-200/80 bg-white space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-heading font-semibold text-slate-700">Tiến độ hao mòn ước tính</span>
                    <span className="font-heading font-semibold text-blue-700 tabular-nums">{usedPct}% đã hao mòn</span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        usedPct >= 90 ? 'bg-amber-500' : 'bg-blue-700'
                      }`}
                      style={{ width: `${usedPct}%` }}
                    />
                  </div>
                  <p className="text-xs text-slate-500">
                    {asset.yearInUse
                      ? `Bắt đầu sử dụng năm ${asset.yearInUse} (${yearsUsed} năm vận hành).`
                      : 'Chưa cập nhật năm đưa vào sử dụng.'}
                  </p>
                </div>
              </div>
            );
          })()}
        </div>
      </div>
    </div>
  );
}
