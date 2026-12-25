import React, { useState } from 'react';
import { CheckCircle2, Clock, Download, Loader2 } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { apiDownload, apiPost } from '../lib/api';
import { useToast } from './ui/Toast';
import {
  StockVoucherLike,
  formatVoucherDateVi,
  getWarehouseStepMeta,
  hasIssueVoucher,
  hasReceiptVoucher,
  hasStockVoucherInfo,
} from '../utils/stockVoucher';

interface StockVoucherDisplayGridProps {
  asset: StockVoucherLike;
  assetId?: number;
  canManage?: boolean;
  compact?: boolean;
  emptyText?: string;
  onConfirmed?: (updated: any) => void;
}

/**
 * Displays recorded Mẫu C30-HD (PNK) & C31-HD (PXK) details, paper-signing workflow status,
 * official Excel export buttons, and post-signature "Nhập kho chính thức" / "Xuất kho chính thức" buttons.
 */
export default function StockVoucherDisplayGrid({
  asset,
  assetId,
  canManage = false,
  compact = false,
  emptyText = 'Chưa ghi thông tin phiếu nhập / xuất kho.',
  onConfirmed,
}: StockVoucherDisplayGridProps) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [downloading, setDownloading] = useState<'C30' | 'C31' | null>(null);
  const [confirming, setConfirming] = useState<'IMPORT' | 'ISSUE' | null>(null);

  const hasSignatories = Boolean(
    asset.warehouseKeeper || asset.voucherCreatorName || asset.chiefAccountantName || asset.directorName
  );
  const stepMeta = getWarehouseStepMeta(asset);

  const handleDownloadVoucher = async (type: 'C30' | 'C31') => {
    if (!assetId) return;
    setDownloading(type);
    try {
      const filename =
        type === 'C30' ? `PhieuNhapKho_C30HD_${assetId}.xlsx` : `PhieuXuatKho_C31HD_${assetId}.xlsx`;
      await apiDownload(`/export/voucher/${assetId}?type=${type}`, filename);
      toast.success(
        type === 'C30'
          ? 'Đã xuất Mẫu C30-HD (Phiếu nhập kho). Vui lòng in ký giấy rồi bấm "Nhập kho chính thức".'
          : 'Đã xuất Mẫu C31-HD (Phiếu xuất kho). Vui lòng in ký giấy rồi bấm "Xuất kho chính thức".'
      );
    } catch (err: any) {
      toast.error(err?.message || 'Không thể tải phiếu Excel.');
    } finally {
      setDownloading(null);
    }
  };

  const handleConfirmWarehouse = async (action: 'IMPORT' | 'ISSUE') => {
    if (!assetId || !canManage) return;
    setConfirming(action);
    try {
      const updated = await apiPost(`/assets/${assetId}/confirm-warehouse`, { action });
      toast.success(
        action === 'IMPORT'
          ? 'Đã xác nhận Nhập kho chính thức (sau khi ký C30-HD giấy)!'
          : 'Đã xác nhận Xuất kho chính thức (sau khi ký C31-HD giấy)!'
      );
      queryClient.invalidateQueries({ queryKey: ['asset', assetId] });
      queryClient.invalidateQueries({ queryKey: ['assets'] });
      queryClient.invalidateQueries({ queryKey: ['new-assets-report'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] });
      onConfirmed?.(updated);
    } catch (err: any) {
      toast.error(err?.message || 'Không thể xác nhận nhập/xuất kho chính thức.');
    } finally {
      setConfirming(null);
    }
  };

  if (!hasStockVoucherInfo(asset) && !hasSignatories && !asset.isNewAsset) {
    return <p className="text-xs text-slate-500">{emptyText}</p>;
  }

  const toneBadgeClass =
    stepMeta.tone === 'cyan'
      ? 'border-cyan-200 bg-cyan-50 text-cyan-800'
      : stepMeta.tone === 'emerald'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
      : 'border-amber-200 bg-amber-50 text-amber-900';

  return (
    <div className="space-y-3 text-xs">
      {/* Workflow Stepper & Action Strip */}
      <div className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${toneBadgeClass}`}>
            {stepMeta.isImported ? (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Clock className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{stepMeta.label}</span>
          </div>
          {assetId && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={downloading !== null}
                onClick={() => handleDownloadVoucher('C30')}
                className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                {downloading === 'C30' ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Download className="w-3 h-3" />
                )}
                <span>Xuất C30-HD</span>
              </button>
              <button
                type="button"
                disabled={downloading !== null}
                onClick={() => handleDownloadVoucher('C31')}
                className="inline-flex items-center gap-1 rounded-md border border-cyan-300 bg-cyan-50 px-2.5 py-1 text-[11px] font-semibold text-cyan-800 hover:bg-cyan-100 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                {downloading === 'C31' ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Download className="w-3 h-3" />
                )}
                <span>Xuất C31-HD</span>
              </button>
            </div>
          )}
        </div>

        {canManage && assetId && (!stepMeta.isImported || !stepMeta.isIssued) && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <span className="text-[11px] text-slate-500">
              {!stepMeta.isImported
                ? 'Sau khi in C30-HD & ký giấy đầy đủ, bấm xác nhận bên cạnh:'
                : 'Sau khi ký giấy C31-HD bàn giao, bấm xác nhận xuất kho:'}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {!stepMeta.isImported && (
                <button
                  type="button"
                  disabled={confirming !== null}
                  onClick={() => handleConfirmWarehouse('IMPORT')}
                  className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 hover:bg-emerald-800 px-3 py-1.5 text-[11px] font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 shadow-2xs"
                >
                  {confirming === 'IMPORT' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  <span>Nhập kho chính thức</span>
                </button>
              )}
              {!stepMeta.isIssued && (
                <button
                  type="button"
                  disabled={confirming !== null}
                  onClick={() => handleConfirmWarehouse('ISSUE')}
                  className="inline-flex items-center gap-1.5 rounded-md bg-cyan-700 hover:bg-cyan-800 px-3 py-1.5 text-[11px] font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 shadow-2xs"
                >
                  {confirming === 'ISSUE' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  <span>Xuất kho chính thức</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Voucher Details */}
      <div className={compact ? 'grid grid-cols-1 gap-2.5' : 'grid grid-cols-1 md:grid-cols-2 gap-3'}>
        {/* C30-HD */}
        <div className="rounded-lg border border-emerald-200/80 bg-white p-3 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[10px] font-bold uppercase tracking-wide text-emerald-700">
              Phiếu nhập kho (Mẫu C30-HD)
            </div>
            {asset.receiptConfirmedAt ? (
              <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2 py-0.5 whitespace-nowrap">
                Đã nhập CT {formatVoucherDateVi(asset.receiptConfirmedAt)}
              </span>
            ) : (
              <span className="text-[10px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-full px-2 py-0.5 whitespace-nowrap">
                Chờ ký giấy
              </span>
            )}
          </div>

          {hasReceiptVoucher(asset) ? (
            <div className="space-y-1 text-slate-700">
              <div>
                <span className="text-slate-400">Số PNK:</span>{' '}
                <span className="font-mono font-semibold text-slate-900">
                  {asset.receiptVoucherCode || '—'}
                </span>
                {asset.receiptDate && (
                  <span className="ml-2 text-slate-500">· Ngày {formatVoucherDateVi(asset.receiptDate)}</span>
                )}
              </div>
              {(asset.delivererName || asset.delivererUnit) && (
                <div className="break-words">
                  <span className="text-slate-400">Người giao:</span>{' '}
                  {asset.delivererName || '—'}
                  {asset.delivererUnit ? ` (${asset.delivererUnit})` : ''}
                </div>
              )}
              {asset.supplierName && (
                <div className="break-words">
                  <span className="text-slate-400">NCC:</span> {asset.supplierName}
                </div>
              )}
              {asset.receiptBasis && (
                <div className="break-words">
                  <span className="text-slate-400">Căn cứ:</span> {asset.receiptBasis}
                </div>
              )}
              {(asset.receiptWarehouse || asset.receiptWarehouseLocation) && (
                <div className="break-words">
                  <span className="text-slate-400">Nhập tại kho:</span>{' '}
                  {asset.receiptWarehouse || '—'}
                  {asset.receiptWarehouseLocation ? ` · ${asset.receiptWarehouseLocation}` : ''}
                </div>
              )}
              {(asset.receiptDocQty !== null && asset.receiptDocQty !== undefined && asset.receiptDocQty !== '') ||
              asset.receiptAttachedDocs ? (
                <div className="break-words text-slate-600">
                  {asset.receiptDocQty !== null && asset.receiptDocQty !== undefined && asset.receiptDocQty !== '' && (
                    <span>
                      <span className="text-slate-400">SL chứng từ:</span> {asset.receiptDocQty}
                    </span>
                  )}
                  {asset.receiptAttachedDocs && (
                    <span className="ml-2">
                      <span className="text-slate-400">Kèm theo:</span> {asset.receiptAttachedDocs}
                    </span>
                  )}
                </div>
              ) : null}
              {asset.receiptConfirmedBy && (
                <div className="text-[11px] text-emerald-700 pt-1">
                  Xác nhận nhập chính thức bởi: <strong>{asset.receiptConfirmedBy}</strong>
                </div>
              )}
            </div>
          ) : (
            <div className="text-slate-400 italic">Chưa ghi thông tin phiếu nhập</div>
          )}
        </div>

        {/* C31-HD */}
        <div className="rounded-lg border border-cyan-200/80 bg-white p-3 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[10px] font-bold uppercase tracking-wide text-cyan-700">
              Phiếu xuất kho (Mẫu C31-HD)
            </div>
            {asset.issueConfirmedAt ? (
              <span className="text-[10px] font-semibold text-cyan-800 bg-cyan-50 border border-cyan-200 rounded-full px-2 py-0.5 whitespace-nowrap">
                Đã xuất CT {formatVoucherDateVi(asset.issueConfirmedAt)}
              </span>
            ) : (
              <span className="text-[10px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-full px-2 py-0.5 whitespace-nowrap">
                Chờ ký giấy
              </span>
            )}
          </div>

          {hasIssueVoucher(asset) ? (
            <div className="space-y-1 text-slate-700">
              <div>
                <span className="text-slate-400">Số PXK:</span>{' '}
                <span className="font-mono font-semibold text-slate-900">
                  {asset.issueVoucherCode || '—'}
                </span>
                {asset.issueDate && (
                  <span className="ml-2 text-slate-500">· Ngày {formatVoucherDateVi(asset.issueDate)}</span>
                )}
              </div>
              {(asset.receiverName || asset.receiverUnit) && (
                <div className="break-words">
                  <span className="text-slate-400">Người nhận:</span>{' '}
                  {asset.receiverName || '—'}
                  {asset.receiverUnit ? ` · ${asset.receiverUnit}` : ''}
                </div>
              )}
              {asset.issueReason && (
                <div className="break-words">
                  <span className="text-slate-400">Lý do xuất:</span> {asset.issueReason}
                </div>
              )}
              {(asset.issueWarehouse || asset.issueWarehouseLocation) && (
                <div className="break-words">
                  <span className="text-slate-400">Xuất tại kho:</span>{' '}
                  {asset.issueWarehouse || '—'}
                  {asset.issueWarehouseLocation ? ` · ${asset.issueWarehouseLocation}` : ''}
                </div>
              )}
              {(asset.issueDocQty !== null && asset.issueDocQty !== undefined && asset.issueDocQty !== '') ||
              asset.issueAttachedDocs ? (
                <div className="break-words text-slate-600">
                  {asset.issueDocQty !== null && asset.issueDocQty !== undefined && asset.issueDocQty !== '' && (
                    <span>
                      <span className="text-slate-400">SL chứng từ:</span> {asset.issueDocQty}
                    </span>
                  )}
                  {asset.issueAttachedDocs && (
                    <span className="ml-2">
                      <span className="text-slate-400">Kèm theo:</span> {asset.issueAttachedDocs}
                    </span>
                  )}
                </div>
              ) : null}
              {asset.issueConfirmedBy && (
                <div className="text-[11px] text-cyan-800 pt-1">
                  Xác nhận xuất chính thức bởi: <strong>{asset.issueConfirmedBy}</strong>
                </div>
              )}
            </div>
          ) : (
            <div className="text-slate-400 italic">Chưa ghi thông tin phiếu xuất</div>
          )}
        </div>
      </div>

      {/* Common metadata bar */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-600">
        <span>
          <span className="text-slate-400">ĐVT:</span> <strong>{asset.unitOfMeasure || 'Cái'}</strong>
        </span>
        {asset.voucherCreatorName && (
          <span>
            <span className="text-slate-400">Người lập:</span> <strong>{asset.voucherCreatorName}</strong>
          </span>
        )}
        {asset.warehouseKeeper && (
          <span>
            <span className="text-slate-400">Thủ kho:</span> <strong>{asset.warehouseKeeper}</strong>
          </span>
        )}
        {asset.chiefAccountantName && (
          <span>
            <span className="text-slate-400">KTT:</span> <strong>{asset.chiefAccountantName}</strong>
          </span>
        )}
        {asset.directorName && (
          <span>
            <span className="text-slate-400">Thủ trưởng ĐV:</span> <strong>{asset.directorName}</strong>
          </span>
        )}
      </div>
    </div>
  );
}
