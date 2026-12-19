import React from 'react';
import { StockVoucherLike, formatVoucherDateVi, hasIssueVoucher, hasReceiptVoucher, hasStockVoucherInfo } from '../utils/stockVoucher';

interface StockVoucherDisplayGridProps {
  asset: StockVoucherLike;
  emptyText?: string;
}

/** Displays recorded stock receipt (PNK) and issue (PXK) voucher details for an asset. */
export default function StockVoucherDisplayGrid({
  asset,
  emptyText = 'Chưa ghi bổ sung thông tin phiếu nhập / xuất kho.',
}: StockVoucherDisplayGridProps) {
  if (!hasStockVoucherInfo(asset)) {
    return <p className="text-xs text-slate-500">{emptyText}</p>;
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
      <div className="rounded-lg border border-emerald-200/70 bg-white p-2.5 space-y-1">
        <div className="text-[10px] font-bold uppercase tracking-wide text-emerald-700">
          Phiếu nhập kho (PNK)
        </div>
        {hasReceiptVoucher(asset) ? (
          <>
            <div className="text-slate-800">
              <span className="text-slate-400">Số phiếu:</span>{' '}
              <span className="font-mono font-semibold">{asset.receiptVoucherCode || '—'}</span>
            </div>
            <div className="text-slate-700">
              <span className="text-slate-400">Ngày nhập:</span>{' '}
              <span>{formatVoucherDateVi(asset.receiptDate) || '—'}</span>
            </div>
            {asset.supplierName && (
              <div className="text-slate-700 break-words">
                <span className="text-slate-400">NCC / Giao:</span> {asset.supplierName}
              </div>
            )}
          </>
        ) : (
          <div className="text-slate-400 italic">Chưa ghi phiếu nhập</div>
        )}
      </div>

      <div className="rounded-lg border border-cyan-200/70 bg-white p-2.5 space-y-1">
        <div className="text-[10px] font-bold uppercase tracking-wide text-cyan-700">
          Phiếu xuất kho (PXK)
        </div>
        {hasIssueVoucher(asset) || asset.warehouseKeeper ? (
          <>
            <div className="text-slate-800">
              <span className="text-slate-400">Số phiếu:</span>{' '}
              <span className="font-mono font-semibold">{asset.issueVoucherCode || '—'}</span>
            </div>
            <div className="text-slate-700">
              <span className="text-slate-400">Ngày xuất:</span>{' '}
              <span>{formatVoucherDateVi(asset.issueDate) || '—'}</span>
            </div>
            {asset.receiverName && (
              <div className="text-slate-700 break-words">
                <span className="text-slate-400">Người nhận:</span> {asset.receiverName}
              </div>
            )}
            {asset.warehouseKeeper && (
              <div className="text-slate-700 break-words">
                <span className="text-slate-400">Thủ kho:</span> {asset.warehouseKeeper}
              </div>
            )}
          </>
        ) : (
          <div className="text-slate-400 italic">Chưa ghi phiếu xuất</div>
        )}
      </div>
    </div>
  );
}
