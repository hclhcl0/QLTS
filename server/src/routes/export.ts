import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { canAccessAssetRecord, getManagingUnitForRole, requireAuth } from '../middleware/auth';
import ExcelJS from 'exceljs';
import {
  buildCnttPresetFilters,
  buildNewAssetsReportWhere,
  buildSmartAssetSearch,
  filterNewAssetsByVoucherState,
  sortAssetsMultiLevel,
} from './assets';
import { buildFloorPrismaCondition, buildRoomPrismaCondition } from '../utils/floorUtils';
import { combineAssetSpecsText } from '../utils/hardwareSpecs';
import {
  formatStockVoucherSummary,
  formatVoucherDateVi,
  numberToVietnameseWords,
  parseVoucherDate,
} from '../utils/stockVoucher';

const router = Router();
const prisma = new PrismaClient();

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FF000000' } },
  left: { style: 'thin', color: { argb: 'FF000000' } },
  bottom: { style: 'thin', color: { argb: 'FF000000' } },
  right: { style: 'thin', color: { argb: 'FF000000' } }
};

const DOUBLE_BOTTOM_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FF000000' } },
  left: { style: 'thin', color: { argb: 'FF000000' } },
  bottom: { style: 'double', color: { argb: 'FF000000' } },
  right: { style: 'thin', color: { argb: 'FF000000' } }
};

// 1. Xuất danh sách tài sản (Có định dạng chuẩn, kẻ bảng, kẻ ô)
router.get('/assets', requireAuth, async (req: any, res) => {
  try {
    const {
      departmentId,
      managingUnit,
      status,
      buildingAsset,
      floor,
      locationDetail,
      assetGroup,
      search,
      categoryId,
      location,
      sortBy = 'assetCode',
      sortOrder = 'asc',
      sortBy2 = '',
      sortOrder2 = 'asc',
    } = req.query;
    const andFilters: any[] = [];

    if (req.user?.role === 'DEPARTMENT' && req.user.departmentId) {
      andFilters.push({ departmentId: req.user.departmentId });
    } else if (departmentId) {
      andFilters.push({ departmentId: parseInt(departmentId as string) });
    }

    if (managingUnit) andFilters.push({ managingUnit });
    if (categoryId) andFilters.push({ categoryId: parseInt(categoryId as string) });
    if (location && typeof location === 'string' && location.trim()) {
      andFilters.push({ location: location.trim() });
    }
    if (buildingAsset !== undefined && buildingAsset !== '') {
      andFilters.push({ buildingAsset: parseInt(buildingAsset as string) || 0 });
    }
    const floorCond = buildFloorPrismaCondition(floor);
    if (floorCond) andFilters.push(floorCond);
    const roomCond = buildRoomPrismaCondition(locationDetail);
    if (roomCond) andFilters.push(roomCond);
    if (assetGroup && typeof assetGroup === 'string' && assetGroup.trim()) {
      const gParts = assetGroup.split(',').map((s) => s.trim()).filter(Boolean);
      andFilters.push({ assetGroup: gParts.length > 1 ? { in: gParts } : gParts[0] });
    }
    if (search && typeof search === 'string' && search.trim()) {
      andFilters.push(...buildSmartAssetSearch(search));
    }
    if (status && typeof status === 'string' && status.trim()) {
      const parts = status.split(',').map((s) => s.trim()).filter(Boolean);
      andFilters.push({ status: parts.length > 1 ? { in: parts } : parts[0] });
    }
    andFilters.push(...buildCnttPresetFilters(req.query));

    if (req.user) {
      if (req.user.role === 'MANAGER_CNTT') andFilters.push({ managingUnit: 'CNTT' });
      else if (req.user.role === 'MANAGER_DUOC') andFilters.push({ managingUnit: 'DUOC' });
      else if (req.user.role === 'MANAGER_TCHC') andFilters.push({ managingUnit: 'TCHC' });
    }

    const where = andFilters.length > 0 ? { AND: andFilters } : {};
    const rawAssets = await prisma.asset.findMany({
      where,
      include: { category: true, department: true },
    });
    const assets = sortAssetsMultiLevel(
      rawAssets,
      String(sortBy || 'assetCode'),
      (sortOrder as string)?.toLowerCase() === 'desc' ? 'desc' : 'asc',
      String(sortBy2 || ''),
      (sortOrder2 as string)?.toLowerCase() === 'desc' ? 'desc' : 'asc'
    );

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Danh Sách Tài Sản', {
      views: [{ showGridLines: true }]
    });

    sheet.pageSetup = {
      orientation: 'landscape',
      paperSize: 9, // A4
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0
    };

    // Header 1: Đơn vị
    const r1 = sheet.addRow(['ĐƠN VỊ: TRUNG TÂM KIỂM SOÁT BỆNH TẬT TP ĐÀ NẴNG', '', '', '', '', '', '', '', '', '', '']);
    r1.font = { name: 'Times New Roman', size: 11, bold: true };

    const r2 = sheet.addRow(['MÃ ĐV SDNS: 1127644', '', '', '', '', '', '', '', '', '', '']);
    r2.font = { name: 'Times New Roman', size: 11, bold: true };

    sheet.addRow([]);

    // Header 2: Title
    const titleRow = sheet.addRow(['DANH MỤC TRANG THIẾT BỊ & TÀI SẢN NĂM 2026', '', '', '', '', '', '', '', '', '', '']);
    titleRow.font = { name: 'Times New Roman', size: 15, bold: true, color: { argb: 'FF1E3A8A' } };
    titleRow.alignment = { horizontal: 'center' };
    sheet.mergeCells(`A${titleRow.number}:K${titleRow.number}`);

    const subTitleRow = sheet.addRow([`Tổng số: ${assets.length.toLocaleString('vi-VN')} tài sản | Thời điểm xuất: ${new Date().toLocaleDateString('vi-VN')}`]);
    subTitleRow.font = { name: 'Times New Roman', size: 11, italic: true };
    subTitleRow.alignment = { horizontal: 'center' };
    sheet.mergeCells(`A${subTitleRow.number}:K${subTitleRow.number}`);

    sheet.addRow([]);

    // Table Header
    const hRow = sheet.addRow([
      'STT',
      'Mã tài sản',
      'Tên thiết bị / Tài sản',
      'Cấu hình / Thông số kỹ thuật',
      'Khối quản lý',
      'Khoa / Phòng sử dụng',
      'Vị trí / Tầng',
      'Năm SD',
      'Trạng thái',
      'Nguyên giá (VNĐ)',
      'Chứng từ Nhập / Xuất kho'
    ]);

    hRow.height = 28;
    hRow.eachCell(cell => {
      cell.font = { name: 'Times New Roman', size: 10, bold: true };
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
      cell.border = THIN_BORDER;
    });

    sheet.columns = [
      { key: 'stt', width: 6 },
      { key: 'assetCode', width: 16 },
      { key: 'name', width: 34 },
      { key: 'specifications', width: 32 },
      { key: 'managingUnit', width: 18 },
      { key: 'department', width: 28 },
      { key: 'location', width: 20 },
      { key: 'yearInUse', width: 10 },
      { key: 'status', width: 16 },
      { key: 'originalPrice', width: 18 },
      { key: 'stockVoucher', width: 30 }
    ];

    let totalPrice = 0;

    assets.forEach((a, idx) => {
      const price = a.originalPrice || 0;
      totalPrice += price;

      const unitText = a.managingUnit === 'DUOC' ? 'Khoa Dược (TBYT)' :
                       a.managingUnit === 'CNTT' ? 'Tổ CNTT' :
                       (a as any).buildingAsset === 1 ? 'TCHC (Tòa nhà)' : 'TCHC (Hành chính)';

      const statusText = a.status === 'DANG_SU_DUNG' ? 'Đang sử dụng' :
                         a.status === 'HONG' ? 'Hỏng' :
                         a.status === 'CHO_THANH_LY' ? 'Chờ thanh lý' :
                         a.status === 'BAO_TRI' ? 'Bảo trì' : a.status;

      const row = sheet.addRow([
        idx + 1,
        a.assetCode,
        a.name,
        combineAssetSpecsText(a.specifications, a.hardwareSpecs),
        unitText,
        a.department?.name || 'CDC Đà Nẵng',
        `${a.floor || a.locationDetail || ''} (${a.location || 'Cơ sở 1'})`,
        a.yearInUse || '',
        statusText,
        price > 0 ? price : '',
        formatStockVoucherSummary(a)
      ]);

      row.height = 22;
      row.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
      row.getCell(2).alignment = { horizontal: 'center', vertical: 'middle' };
      row.getCell(2).font = { name: 'Times New Roman', size: 10, bold: true };
      row.getCell(3).alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
      row.getCell(4).alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
      row.getCell(5).alignment = { horizontal: 'center', vertical: 'middle' };
      row.getCell(6).alignment = { horizontal: 'left', vertical: 'middle' };
      row.getCell(7).alignment = { horizontal: 'left', vertical: 'middle' };
      row.getCell(8).alignment = { horizontal: 'center', vertical: 'middle' };
      row.getCell(9).alignment = { horizontal: 'center', vertical: 'middle' };
      row.getCell(10).alignment = { horizontal: 'right', vertical: 'middle' };
      row.getCell(10).numFmt = '#,##0';
      row.getCell(11).alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };

      row.eachCell({ includeEmpty: true }, cell => {
        cell.border = THIN_BORDER;
        cell.font = cell.font || { name: 'Times New Roman', size: 10 };
      });
    });

    // Total Row
    const totalRow = sheet.addRow([
      'TỔNG CỘNG', '', '', '', '', '', '', '', '',
      totalPrice > 0 ? totalPrice : '',
      ''
    ]);
    totalRow.height = 24;
    sheet.mergeCells(`A${totalRow.number}:I${totalRow.number}`);
    totalRow.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
    totalRow.getCell(1).font = { name: 'Times New Roman', size: 11, bold: true };
    totalRow.getCell(10).alignment = { horizontal: 'right', vertical: 'middle' };
    totalRow.getCell(10).font = { name: 'Times New Roman', size: 11, bold: true };
    totalRow.getCell(10).numFmt = '#,##0';

    totalRow.eachCell({ includeEmpty: true }, cell => {
      cell.border = DOUBLE_BOTTOM_BORDER;
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename=Danh_Muc_Tai_San_CDC_Da_Nang_2026.xlsx');
    await workbook.xlsx.write(res);
    res.end();
  } catch (error) {
    console.error('Error exporting assets:', error);
    res.status(500).json({ error: 'Error exporting assets' });
  }
});

// Helper: convert 1-based index to Excel column letter (e.g. 1 -> A, 13 -> M, 27 -> AA)
function toColLetter(colIdx: number): string {
  let letter = '';
  let temp = colIdx;
  while (temp > 0) {
    const rem = (temp - 1) % 26;
    letter = String.fromCharCode(65 + rem) + letter;
    temp = Math.floor((temp - 1) / 26);
  }
  return letter;
}

// 2. Xuất biểu mẫu kiểm kê C53-HD chuẩn của CDC Đà Nẵng (Chuẩn 100% biểu mẫu Bộ Tài Chính & Kẻ ô toàn diện)
router.get('/c53-hd', requireAuth, async (req: any, res) => {
  try {
    const { 
      departmentId, managingUnit, buildingAsset, floor, locationDetail, assetGroup, search, inventoryDate, signaturesJson, visibleColumns,
      sortBy = 'assetCode', sortOrder = 'asc', sortBy2 = '', sortOrder2 = 'asc'
    } = req.query;
    const andFilters: any[] = [];

    if (req.user?.role === 'DEPARTMENT' && req.user.departmentId) {
      andFilters.push({ departmentId: req.user.departmentId });
    } else if (departmentId) {
      andFilters.push({ departmentId: parseInt(departmentId as string) });
    }

    if (managingUnit) andFilters.push({ managingUnit });
    if (buildingAsset !== undefined && buildingAsset !== '') {
      andFilters.push({ buildingAsset: parseInt(buildingAsset as string) });
    }
    const floorCond = buildFloorPrismaCondition(floor);
    if (floorCond) andFilters.push(floorCond);
    const roomCond = buildRoomPrismaCondition(locationDetail);
    if (roomCond) andFilters.push(roomCond);
    if (assetGroup && typeof assetGroup === 'string' && assetGroup.trim()) {
      const parts = assetGroup.split(',').map((s) => s.trim()).filter(Boolean);
      andFilters.push({ assetGroup: parts.length > 1 ? { in: parts } : parts[0] });
    }
    if (search && typeof search === 'string' && search.trim()) {
      andFilters.push(...buildSmartAssetSearch(search));
    }
    andFilters.push(...buildCnttPresetFilters(req.query));

    if (req.user) {
      if (req.user.role === 'MANAGER_CNTT') andFilters.push({ managingUnit: 'CNTT' });
      else if (req.user.role === 'MANAGER_DUOC') andFilters.push({ managingUnit: 'DUOC' });
      else if (req.user.role === 'MANAGER_TCHC') andFilters.push({ managingUnit: 'TCHC' });
    }

    const targetDeptId =
      req.user?.role === 'DEPARTMENT' && req.user.departmentId
        ? req.user.departmentId
        : departmentId
        ? parseInt(departmentId as string)
        : null;
    const dept = targetDeptId
      ? await prisma.department.findUnique({ where: { id: targetDeptId } })
      : null;

    const validSortOrder = (sortOrder as string)?.toLowerCase() === 'desc' ? 'desc' : 'asc';
    const validSortOrder2 = (sortOrder2 as string)?.toLowerCase() === 'desc' ? 'desc' : 'asc';
    const where = andFilters.length > 0 ? { AND: andFilters } : {};

    const rawAssets = await prisma.asset.findMany({
      where,
      include: { category: true, department: true },
    });

    const assets = sortAssetsMultiLevel(
      rawAssets,
      String(sortBy === 'user' ? 'assignedTo' : sortBy || 'assetCode'),
      validSortOrder,
      String(sortBy2 || ''),
      validSortOrder2
    );

    // Custom signatures if passed from client
    let sigs: any = {};
    if (signaturesJson) {
      try { sigs = JSON.parse(signaturesJson as string); } catch {}
    }

    const reporterNames = sigs.membersText || '- Trần Văn Vũ\n- Phan Thanh Hoàn\n- Trần Thị Liên\n- Huỳnh Thị Thanh Tú';
    const isCntt = managingUnit === 'CNTT' || (req.user && req.user.role === 'MANAGER_CNTT');
    const leaderTitle = sigs.leaderTitle || (isCntt ? (dept ? `Trưởng ${dept.name}` : 'TỔ TRƯỞNG TỔ CNTT') : managingUnit === 'TCHC' ? 'TRƯỞNG PHÒNG TCHC' : 'PHỤ TRÁCH KHOA DƯỢC - VTYT');
    const leaderName = sigs.leaderName || (isCntt ? 'KTV. Phan Thanh Hoàn' : managingUnit === 'TCHC' ? 'Ông. Trần Liên' : 'DS. Mai Thị Tính');
    const tcktName = sigs.financeName || 'Ông. Hồ Phú Quảng';
    const directorName = sigs.presidentName || 'Ông. Nguyễn Đại Vĩnh';
    const reportDateStr = inventoryDate || '15 tháng 01 năm 2026';

    let unitTitle = 'TOÀN TRUNG TÂM';
    if (isCntt) {
      unitTitle = dept ? `THIẾT BỊ CNTT ${dept.name.toUpperCase()}` : 'THIẾT BỊ CÔNG NGHỆ THÔNG TIN (TỔ CNTT QUẢN LÝ)';
    } else if (dept) {
      unitTitle = `KHOA / PHÒNG: ${dept.name.toUpperCase()}`;
    } else if (managingUnit === 'DUOC') {
      unitTitle = 'KHỐI TRANG THIẾT BỊ Y TẾ (KHOA DƯỢC QUẢN LÝ)';
    } else if (managingUnit === 'TCHC' && buildingAsset === '1') {
      unitTitle = `HẠ TẦNG CƠ SỞ VẬT CHẤT TÒA NHÀ (${floor || 'CÁC TẦNG'})`;
    } else if (managingUnit === 'TCHC') {
      unitTitle = 'THIẾT BỊ HÀNH CHÍNH & CÔNG CỤ DỤNG CỤ (PHÒNG TCHC QUẢN LÝ)';
    }

    const ALL_COLUMNS: Record<string, {
      key: string;
      header: string;
      width: number;
      align: 'left' | 'center' | 'right';
      bold?: boolean;
      numFmt?: string;
      getValue: (a: any, idx: number) => any;
      isTotal?: boolean;
    }> = {
      stt: {
        key: 'stt',
        header: 'STT',
        width: 5.5,
        align: 'center',
        getValue: (_, idx) => idx + 1
      },
      name: {
        key: 'name',
        header: 'TÀI SẢN',
        width: 36,
        align: 'left',
        getValue: (a) => {
          const combinedSpecs = combineAssetSpecsText(a.specifications, a.hardwareSpecs);
          return a.name + (combinedSpecs ? `\n- ${combinedSpecs}` : '');
        }
      },
      oldAssetCode: {
        key: 'oldAssetCode',
        header: 'Mã số cũ',
        width: 16,
        align: 'center',
        getValue: (a) => a.oldAssetCode || ''
      },
      assetCode: {
        key: 'assetCode',
        header: 'Mã số mới',
        width: 17,
        align: 'center',
        bold: true,
        getValue: (a) => a.assetCode || ''
      },
      yearInUse: {
        key: 'yearInUse',
        header: 'Năm đưa vào SD',
        width: 10,
        align: 'center',
        getValue: (a) => a.yearInUse || ''
      },
      bookQty: {
        key: 'bookQty',
        header: 'Sổ sách (SL)',
        width: 10,
        align: 'center',
        getValue: (a) => a.bookQuantity || 1,
        isTotal: true
      },
      actualQty: {
        key: 'actualQty',
        header: 'Thực tế KK (SL)',
        width: 11,
        align: 'center',
        bold: true,
        getValue: (a) => (a.actualQuantity !== undefined && a.actualQuantity !== null ? a.actualQuantity : (a.bookQuantity || 1)),
        isTotal: true
      },
      diff: {
        key: 'diff',
        header: 'Chênh lệch',
        width: 10,
        align: 'center',
        getValue: (a) => {
          const bQty = a.bookQuantity || 1;
          const aQty = a.actualQuantity !== undefined && a.actualQuantity !== null ? a.actualQuantity : bQty;
          const diff = a.quantityDifference !== undefined && a.quantityDifference !== null ? a.quantityDifference : (aQty - bQty);
          return diff !== 0 ? diff : '-';
        },
        isTotal: true
      },
      price: {
        key: 'price',
        header: 'Đơn giá (đ)',
        width: 14,
        align: 'right',
        numFmt: '#,##0',
        getValue: (a) => (a.originalPrice && a.originalPrice > 0 ? a.originalPrice : '')
      },
      total: {
        key: 'total',
        header: 'Thành tiền (đ)',
        width: 16,
        align: 'right',
        bold: true,
        numFmt: '#,##0',
        getValue: (a) => {
          const aQty = a.actualQuantity !== undefined && a.actualQuantity !== null ? a.actualQuantity : (a.bookQuantity || 1);
          const price = a.originalPrice || 0;
          return price > 0 ? price * aQty : '';
        },
        isTotal: true
      },
      unit: {
        key: 'unit',
        header: 'Bộ phận quản lý',
        width: 14,
        align: 'center',
        getValue: (a) => (a.managingUnit === 'DUOC' ? 'Khoa Dược' : a.managingUnit === 'CNTT' ? 'Tổ CNTT' : 'Phòng TCHC')
      },
      user: {
        key: 'user',
        header: 'Nơi sử dụng / Người SD',
        width: 22,
        align: 'left',
        getValue: (a) => a.locationDetail || a.assignedTo || a.department?.name || ''
      },
      status: {
        key: 'status',
        header: 'Tình trạng sử dụng',
        width: 14,
        align: 'center',
        getValue: (a) => {
          return a.status === 'DANG_SU_DUNG' ? 'Đang sử dụng' :
                 a.status === 'HONG' ? 'Hỏng' :
                 a.status === 'CHO_THANH_LY' ? 'ĐN thanh lý' :
                 a.status === 'BAO_TRI' ? 'Bảo trì' : 
                 a.status === 'KHONG_SU_DUNG' ? 'Không sử dụng' : (a.status || 'Đang sử dụng');
        }
      },
      location: {
        key: 'location',
        header: 'Nơi TS mới chuyển đến',
        width: 15,
        align: 'center',
        getValue: (a) => a.location || 'Cơ sở 1'
      },
      note: {
        key: 'note',
        header: 'Ghi chú',
        width: 18,
        align: 'left',
        getValue: (a) => a.note || ''
      }
    };

    const DEFAULT_KEYS = [
      'stt', 'name', 'oldAssetCode', 'assetCode', 'yearInUse',
      'actualQty', 'price', 'total', 'unit', 'user', 'status', 'location', 'note'
    ];

    let activeKeys = DEFAULT_KEYS;
    if (visibleColumns && typeof visibleColumns === 'string') {
      const parsed = visibleColumns.split(',').map((k: string) => k.trim()).filter((k: string) => ALL_COLUMNS[k]);
      if (parsed.length > 0) {
        if (!parsed.includes('stt')) parsed.unshift('stt');
        if (!parsed.includes('name')) parsed.splice(1, 0, 'name');
        activeKeys = parsed;
      }
    }

    const columns = activeKeys.map(k => ALL_COLUMNS[k]);
    const totalCols = columns.length;

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('BienBan_C53_HD', {
      views: [{ showGridLines: true }]
    });

    sheet.pageSetup = {
      orientation: 'landscape',
      paperSize: 9, // A4
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 }
    };

    const lastColLetter = toColLetter(totalCols);
    const midColLetter = toColLetter(Math.max(2, Math.floor(totalCols / 2)));

    // Row 1-2: Header (Đơn vị & Mẫu số C53-HD)
    const r1 = sheet.addRow(new Array(totalCols).fill(''));
    r1.getCell(1).value = 'Đơn vị: Trung tâm Kiểm soát bệnh tật TP Đà Nẵng';
    r1.getCell(1).font = { name: 'Times New Roman', size: 11, bold: true };
    r1.getCell(totalCols).value = 'Mẫu số C53-HD';
    r1.getCell(totalCols).font = { name: 'Times New Roman', size: 11, bold: true };
    r1.getCell(totalCols).alignment = { horizontal: 'right' };
    sheet.mergeCells(`A1:${midColLetter}1`);

    const r2 = sheet.addRow(new Array(totalCols).fill(''));
    r2.getCell(1).value = 'Mã ĐV SDNS: 1127644';
    r2.getCell(1).font = { name: 'Times New Roman', size: 10, bold: true };
    r2.getCell(totalCols).value = '(Ban hành theo TT số 107/2017/TT-BTC)';
    r2.getCell(totalCols).font = { name: 'Times New Roman', size: 9, italic: true };
    r2.getCell(totalCols).alignment = { horizontal: 'right' };
    sheet.mergeCells(`A2:${midColLetter}2`);

    sheet.addRow([]);

    // Row 4-5: Title
    const titleRow = sheet.addRow(new Array(totalCols).fill(''));
    titleRow.getCell(1).value = 'BIÊN BẢN KIỂM KÊ TÀI SẢN CỐ ĐỊNH NĂM 2026';
    titleRow.font = { name: 'Times New Roman', size: 14, bold: true };
    titleRow.alignment = { horizontal: 'center' };
    sheet.mergeCells(`A${titleRow.number}:${lastColLetter}${titleRow.number}`);

    const subTitleRow = sheet.addRow(new Array(totalCols).fill(''));
    subTitleRow.getCell(1).value = unitTitle;
    subTitleRow.font = { name: 'Times New Roman', size: 12, bold: true, color: { argb: 'FF1E40AF' } };
    subTitleRow.alignment = { horizontal: 'center' };
    sheet.mergeCells(`A${subTitleRow.number}:${lastColLetter}${subTitleRow.number}`);

    sheet.addRow([]);

    // Preambles (Căn cứ & Thành phần hội đồng)
    const p1 = sheet.addRow(['- Căn cứ Quyết định số 05/QĐ-TTKSBT ngày 05/01/2026 của Giám đốc CDC Đà Nẵng về việc thành lập Hội đồng kiểm kê tài sản năm 2026.']);
    p1.font = { name: 'Times New Roman', size: 10, italic: true };
    sheet.mergeCells(`A${p1.number}:${lastColLetter}${p1.number}`);

    const p2 = sheet.addRow(['- Nguồn kinh phí hình thành: Ngân sách Nhà nước cấp & Quỹ phát triển hoạt động sự nghiệp']);
    p2.font = { name: 'Times New Roman', size: 10, italic: true };
    sheet.mergeCells(`A${p2.number}:${lastColLetter}${p2.number}`);

    const p3 = sheet.addRow([`- Hôm nay, ngày ${reportDateStr}, tại Trung tâm Kiểm soát bệnh tật TP Đà Nẵng, chúng tôi gồm:`]);
    p3.font = { name: 'Times New Roman', size: 10, italic: true };
    sheet.mergeCells(`A${p3.number}:${lastColLetter}${p3.number}`);

    const m1 = sheet.addRow(['1. ' + directorName, '', '', 'Giám đốc', '', '', '', '', '', '', '', 'Chủ tịch Hội đồng', '']);
    m1.font = { name: 'Times New Roman', size: 10 };
    sheet.mergeCells(`A${m1.number}:C${m1.number}`);
    sheet.mergeCells(`D${m1.number}:H${m1.number}`);
    sheet.mergeCells(`I${m1.number}:${lastColLetter}${m1.number}`);

    const m2 = sheet.addRow(['2. ' + tcktName, '', '', 'Trưởng phòng TC - KT', '', '', '', '', '', '', '', 'Ủy viên', '']);
    m2.font = { name: 'Times New Roman', size: 10 };
    sheet.mergeCells(`A${m2.number}:C${m2.number}`);
    sheet.mergeCells(`D${m2.number}:H${m2.number}`);
    sheet.mergeCells(`I${m2.number}:${lastColLetter}${m2.number}`);

    const m3 = sheet.addRow(['3. ' + (isCntt ? 'Ông. Trần Văn Vũ' : leaderName), '', '', (isCntt ? 'Trưởng phòng KHNV' : leaderTitle), '', '', '', '', '', '', '', (isCntt ? 'Tổ trưởng' : 'Tổ trưởng Chuyên trách'), '']);
    m3.font = { name: 'Times New Roman', size: 10 };
    sheet.mergeCells(`A${m3.number}:C${m3.number}`);
    sheet.mergeCells(`D${m3.number}:H${m3.number}`);
    sheet.mergeCells(`I${m3.number}:${lastColLetter}${m3.number}`);

    const m4 = sheet.addRow([`4. Đại diện: ${dept ? dept.name : 'Các Khoa / Phòng'}`, '', '', (dept ? (leaderName || 'Trưởng / Phó Đơn vị') : 'Trưởng / Phó Đơn vị'), '', '', '', '', '', '', '', 'Đại diện Khoa', '']);
    m4.font = { name: 'Times New Roman', size: 10 };
    sheet.mergeCells(`A${m4.number}:C${m4.number}`);
    sheet.mergeCells(`D${m4.number}:H${m4.number}`);
    sheet.mergeCells(`I${m4.number}:${lastColLetter}${m4.number}`);

    const m5 = sheet.addRow(['5. Thành viên tổ kiểm kê: ' + reporterNames.replace(/\n/g, ', ')]);
    m5.font = { name: 'Times New Roman', size: 10 };
    sheet.mergeCells(`A${m5.number}:${lastColLetter}${m5.number}`);

    const p4 = sheet.addRow(['Cùng tiến hành kiểm kê tài sản, kết quả như sau:']);
    p4.font = { name: 'Times New Roman', size: 10, italic: true, bold: true };
    sheet.mergeCells(`A${p4.number}:${lastColLetter}${p4.number}`);

    sheet.addRow([]);

    // Table Header 1
    const headerRow1 = sheet.addRow(columns.map(c => c.header));
    headerRow1.height = 28;
    headerRow1.eachCell(cell => {
      cell.font = { name: 'Times New Roman', size: 9.5, bold: true };
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F2F2' } };
      cell.border = THIN_BORDER;
    });

    // Reference Row
    let letterCode = 65; // 'A'
    let numCode = 1;
    const refRowValues = columns.map(c => {
      if (['stt', 'name', 'oldAssetCode', 'assetCode', 'yearInUse'].includes(c.key)) {
        return String.fromCharCode(letterCode++);
      } else {
        return (numCode++).toString();
      }
    });

    const headerRow2 = sheet.addRow(refRowValues);
    headerRow2.height = 18;
    headerRow2.eachCell(cell => {
      cell.font = { name: 'Times New Roman', size: 9, italic: true, bold: true };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF9FAFB' } };
      cell.border = THIN_BORDER;
    });

    sheet.columns = columns.map(c => ({ key: c.key, width: c.width }));

    let totalBookQty = 0;
    let totalActualQty = 0;
    let totalDiffQty = 0;
    let totalValue = 0;

    assets.forEach((a, idx) => {
      const bQty = a.bookQuantity || 1;
      const aQty = a.actualQuantity !== undefined && a.actualQuantity !== null ? a.actualQuantity : bQty;
      const diff = a.quantityDifference !== undefined && a.quantityDifference !== null ? a.quantityDifference : (aQty - bQty);
      const price = a.originalPrice || 0;
      const itemTotal = price > 0 ? price * aQty : 0;

      totalBookQty += bQty;
      totalActualQty += aQty;
      totalDiffQty += diff;
      totalValue += itemTotal;

      const rowValues = columns.map(c => c.getValue(a, idx));
      const row = sheet.addRow(rowValues);
      row.height = combineAssetSpecsText(a.specifications, a.hardwareSpecs) ? 32 : 20;

      columns.forEach((c, colIdx) => {
        const cell = row.getCell(colIdx + 1);
        cell.alignment = { 
          horizontal: c.align, 
          vertical: 'middle', 
          wrapText: c.align === 'left' 
        };
        if (c.bold) cell.font = { name: 'Times New Roman', size: 9.5, bold: true };
        else cell.font = { name: 'Times New Roman', size: 9.5 };
        if (c.numFmt) cell.numFmt = c.numFmt;
        cell.border = THIN_BORDER;
      });
    });

    // Summary Row
    const firstNumColIdx = columns.findIndex(c => ['bookQty', 'actualQty', 'price', 'total'].includes(c.key));
    const mergeUpTo = firstNumColIdx > 0 ? firstNumColIdx : Math.min(2, totalCols);

    const sumValues = columns.map((c, colIdx) => {
      if (colIdx === 0) return 'TỔNG CỘNG';
      if (colIdx < mergeUpTo) return '';
      if (c.key === 'bookQty') return totalBookQty;
      if (c.key === 'actualQty') return totalActualQty;
      if (c.key === 'diff') return totalDiffQty !== 0 ? totalDiffQty : '-';
      if (c.key === 'total') return totalValue > 0 ? totalValue : '';
      return '';
    });

    const sumRow = sheet.addRow(sumValues);
    sumRow.height = 24;
    
    if (mergeUpTo > 1) {
      sheet.mergeCells(`A${sumRow.number}:${toColLetter(mergeUpTo)}${sumRow.number}`);
    }
    sumRow.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
    sumRow.getCell(1).font = { name: 'Times New Roman', size: 10, bold: true };

    columns.forEach((c, colIdx) => {
      const cell = sumRow.getCell(colIdx + 1);
      cell.border = DOUBLE_BOTTOM_BORDER;
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F2F2' } };
      if (['bookQty', 'actualQty', 'diff', 'total'].includes(c.key)) {
        cell.font = { name: 'Times New Roman', size: 10, bold: true };
        cell.alignment = { horizontal: c.align, vertical: 'middle' };
        if (c.numFmt) cell.numFmt = c.numFmt;
      }
    });

    sheet.addRow([]);

    // Signatures Section (4 Columns)
    const c1End = Math.max(1, Math.floor(totalCols * 0.25));
    const c2Start = c1End + 1;
    const c2End = Math.max(c2Start, Math.floor(totalCols * 0.50));
    const c3Start = c2End + 1;
    const c3End = Math.max(c3Start, Math.floor(totalCols * 0.75));
    const c4Start = c3End + 1;
    const c4End = totalCols;

    const l1S = toColLetter(1);
    const l1E = toColLetter(c1End);
    const l2S = toColLetter(c2Start);
    const l2E = toColLetter(c2End);
    const l3S = toColLetter(c3Start);
    const l3E = toColLetter(c3End);
    const l4S = toColLetter(c4Start);
    const l4E = toColLetter(c4End);

    const dateRow = sheet.addRow(new Array(totalCols).fill(''));
    dateRow.getCell(c4Start).value = 'Đà Nẵng, ngày ' + reportDateStr;
    dateRow.font = { name: 'Times New Roman', size: 10, italic: true };
    dateRow.getCell(c4Start).alignment = { horizontal: 'center' };
    if (c4End > c4Start) {
      sheet.mergeCells(`${l4S}${dateRow.number}:${l4E}${dateRow.number}`);
    }

    const sigTitleRow = sheet.addRow(new Array(totalCols).fill(''));
    sigTitleRow.getCell(1).value = 'THÀNH VIÊN TỔ KIỂM KÊ';
    sigTitleRow.getCell(c2Start).value = (dept ? `ĐẠI DIỆN ${dept.name.toUpperCase()}` : leaderTitle.toUpperCase());
    sigTitleRow.getCell(c3Start).value = 'TRƯỞNG PHÒNG TC - KT';
    sigTitleRow.getCell(c4Start).value = 'CHỦ TỊCH HỘI ĐỒNG';
    sigTitleRow.font = { name: 'Times New Roman', size: 10, bold: true };
    if (c1End > 1) sheet.mergeCells(`${l1S}${sigTitleRow.number}:${l1E}${sigTitleRow.number}`);
    if (c2End > c2Start) sheet.mergeCells(`${l2S}${sigTitleRow.number}:${l2E}${sigTitleRow.number}`);
    if (c3End > c3Start) sheet.mergeCells(`${l3S}${sigTitleRow.number}:${l3E}${sigTitleRow.number}`);
    if (c4End > c4Start) sheet.mergeCells(`${l4S}${sigTitleRow.number}:${l4E}${sigTitleRow.number}`);
    sigTitleRow.eachCell(c => { c.alignment = { horizontal: 'center', vertical: 'middle' }; });

    const sigNoteRow = sheet.addRow(new Array(totalCols).fill(''));
    sigNoteRow.getCell(1).value = '(Ký, ghi rõ họ tên)';
    sigNoteRow.getCell(c2Start).value = '(Ký, ghi rõ họ tên)';
    sigNoteRow.getCell(c3Start).value = '(Ký, ghi rõ họ tên)';
    sigNoteRow.getCell(c4Start).value = '(Ký, ghi rõ họ tên, đóng dấu)';
    sigNoteRow.font = { name: 'Times New Roman', size: 9, italic: true };
    if (c1End > 1) sheet.mergeCells(`${l1S}${sigNoteRow.number}:${l1E}${sigNoteRow.number}`);
    if (c2End > c2Start) sheet.mergeCells(`${l2S}${sigNoteRow.number}:${l2E}${sigNoteRow.number}`);
    if (c3End > c3Start) sheet.mergeCells(`${l3S}${sigNoteRow.number}:${l3E}${sigNoteRow.number}`);
    if (c4End > c4Start) sheet.mergeCells(`${l4S}${sigNoteRow.number}:${l4E}${sigNoteRow.number}`);
    sigNoteRow.eachCell(c => { c.alignment = { horizontal: 'center', vertical: 'middle' }; });

    // Spacer rows for physical signatures
    sheet.addRow([]);
    sheet.addRow([]);
    sheet.addRow([]);

    const sigNamesRow = sheet.addRow(new Array(totalCols).fill(''));
    sigNamesRow.getCell(1).value = reporterNames.split('\n')[0] || '- Trần Văn Vũ';
    sigNamesRow.getCell(c2Start).value = leaderName;
    sigNamesRow.getCell(c3Start).value = tcktName;
    sigNamesRow.getCell(c4Start).value = directorName;
    sigNamesRow.font = { name: 'Times New Roman', size: 10, bold: true };
    if (c1End > 1) sheet.mergeCells(`${l1S}${sigNamesRow.number}:${l1E}${sigNamesRow.number}`);
    if (c2End > c2Start) sheet.mergeCells(`${l2S}${sigNamesRow.number}:${l2E}${sigNamesRow.number}`);
    if (c3End > c3Start) sheet.mergeCells(`${l3S}${sigNamesRow.number}:${l3E}${sigNamesRow.number}`);
    if (c4End > c4Start) sheet.mergeCells(`${l4S}${sigNamesRow.number}:${l4E}${sigNamesRow.number}`);
    sigNamesRow.eachCell(c => { c.alignment = { horizontal: 'center', vertical: 'middle' }; });

    // Additional reporter members
    const otherMembers = reporterNames.split('\n').slice(1);
    otherMembers.forEach((mem: string) => {
      const memRow = sheet.addRow(new Array(totalCols).fill(''));
      memRow.getCell(1).value = mem.trim();
      memRow.font = { name: 'Times New Roman', size: 10 };
      if (c1End > 1) sheet.mergeCells(`${l1S}${memRow.number}:${l1E}${memRow.number}`);
    });

    const filePrefix = dept ? dept.code : (isCntt ? 'CNTT' : managingUnit || 'CDC');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename=BienBan_KiemKe_${filePrefix}_2026.xlsx`);
    await workbook.xlsx.write(res);
    res.end();
  } catch (error) {
    console.error('Export C53-HD error:', error);
    res.status(500).json({ error: 'Error exporting C53-HD inventory sheet' });
  }
});

const EXPORT_REPAIR_SOURCE_LABELS: Record<string, string> = {
  THEO_HOP_DONG: 'Theo hợp đồng (Công ty)',
  NGOAI_HOP_DONG: 'Ngoài hợp đồng',
};

const EXPORT_REPAIR_CATEGORY_LABELS: Record<string, string> = {
  SUA_CHUA_PHAN_CUNG: 'Sửa chữa phần cứng / Thiết bị',
  SUA_CHUA_PHAN_MEM: 'Sửa chữa phần mềm / Hệ thống / Mạng',
  THAY_THE_LINH_KIEN: 'Thay thế linh kiện / Vật tư tiêu hao',
  BAO_DUONG_KHAC_PHUC: 'Bảo dưỡng & Khắc phục sự cố tại chỗ',
  SUA_CHUA_LON_GUI_HANG: 'Sửa chữa lớn / Gửi hãng - Công ty xử lý',
};

// 3. Xuất danh sách Báo hỏng, Sửa chữa & Bảo trì (Excel chuẩn CDC Đà Nẵng có sắp xếp theo chỉ định)
router.get('/maintenance', requireAuth, async (req: any, res) => {
  try {
    const {
      departmentId,
      managingUnit,
      status,
      priority,
      repairSource,
      repairCategory,
      phase,
      sortBy = 'date',
      sortOrder = 'desc',
    } = req.query;
    const where: any = {};

    if (req.user?.role === 'DEPARTMENT' && req.user.departmentId) {
      where.departmentId = req.user.departmentId;
    } else if (departmentId && departmentId !== 'ALL') {
      where.departmentId = parseInt(departmentId as string);
    }

    if (status && status !== 'ALL') where.status = status;
    else if (phase === 'BAO_HONG') where.status = 'PENDING';
    else if (phase === 'SUA_CHUA') where.status = { in: ['IN_PROGRESS', 'COMPLETED', 'REJECTED'] };

    if (priority && priority !== 'ALL') where.priority = priority;
    if (repairSource && repairSource !== 'ALL') where.repairSource = String(repairSource);
    if (repairCategory && repairCategory !== 'ALL') where.repairCategory = String(repairCategory);

    let enforcedUnit = managingUnit;
    if (req.user) {
      if (req.user.role === 'MANAGER_CNTT') enforcedUnit = 'CNTT';
      else if (req.user.role === 'MANAGER_DUOC') enforcedUnit = 'DUOC';
      else if (req.user.role === 'MANAGER_TCHC') enforcedUnit = 'TCHC';
    }

    let records = await prisma.maintenanceRequest.findMany({
      where,
      include: {
        asset: { include: { category: true, department: true } },
        department: true
      },
      orderBy: { requestDate: 'desc' }
    });

    if (enforcedUnit && enforcedUnit !== 'ALL') {
      records = records.filter(r => (r as any).managingUnit === enforcedUnit || (r.asset as any)?.managingUnit === enforcedUnit);
    }

    // Dynamic sorting by user-specified criteria
    const isAsc = sortOrder === 'asc';
    records.sort((a: any, b: any) => {
      let comparison = 0;
      if (sortBy === 'repairSource') {
        comparison = ((a as any).repairSource || 'NGOAI_HOP_DONG').localeCompare((b as any).repairSource || 'NGOAI_HOP_DONG', 'vi');
      } else if (sortBy === 'repairCategory') {
        comparison = ((a as any).repairCategory || '').localeCompare((b as any).repairCategory || '', 'vi');
      } else if (sortBy === 'fundingSource') {
        const valA = ((a as any).fundingSource || '').trim();
        const valB = ((b as any).fundingSource || '').trim();
        comparison = valA.localeCompare(valB, 'vi');
      } else if (sortBy === 'status') {
        comparison = (a.status || '').localeCompare(b.status || '');
      } else if (sortBy === 'managingUnit') {
        const uA = (a as any).managingUnit || (a.asset as any)?.managingUnit || '';
        const uB = (b as any).managingUnit || (b.asset as any)?.managingUnit || '';
        comparison = uA.localeCompare(uB);
      } else if (sortBy === 'department') {
        const dA = a.department?.name || '';
        const dB = b.department?.name || '';
        comparison = dA.localeCompare(dB, 'vi');
      } else if (sortBy === 'priority') {
        comparison = (a.priority || '').localeCompare(b.priority || '');
      } else if (sortBy === 'assetCode') {
        const cA = a.asset?.assetCode || '';
        const cB = b.asset?.assetCode || '';
        comparison = cA.localeCompare(cB, undefined, { numeric: true, sensitivity: 'base' });
      } else if (sortBy === 'cost') {
        comparison = (a.repairCost || 0) - (b.repairCost || 0);
      } else {
        comparison = new Date(a.requestDate).getTime() - new Date(b.requestDate).getTime();
      }
      return isAsc ? comparison : -comparison;
    });

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('SuaChua_BaoTri', {
      views: [{ showGridLines: true }]
    });

    sheet.pageSetup = {
      orientation: 'landscape',
      paperSize: 9,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 }
    };

    // Header
    const r1 = sheet.addRow(['TRUNG TÂM KIỂM SOÁT BỆNH TẬT THÀNH PHỐ ĐÀ NẴNG', '', '', '', '', '', '', '', '', '', '', '', '', '', '', 'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM']);
    r1.font = { name: 'Times New Roman', size: 10, bold: true };
    sheet.mergeCells('A1:G1');
    sheet.mergeCells('H1:P1');
    r1.getCell(8).alignment = { horizontal: 'center' };

    const r2 = sheet.addRow(['BỘ PHẬN KỸ THUẬT & QUẢN LÝ TÀI SẢN', '', '', '', '', '', '', '', '', '', '', '', '', '', '', 'Độc lập - Tự do - Hạnh phúc']);
    r2.font = { name: 'Times New Roman', size: 10, italic: true };
    sheet.mergeCells('A2:G2');
    sheet.mergeCells('H2:P2');
    r2.getCell(8).alignment = { horizontal: 'center' };

    sheet.addRow([]);

    const titleRow = sheet.addRow(['DANH SÁCH THEO DÕI BÁO HỎNG & SỬA CHỮA THIẾT BỊ NĂM 2026']);
    titleRow.font = { name: 'Times New Roman', size: 13, bold: true };
    titleRow.alignment = { horizontal: 'center' };
    sheet.mergeCells(`A${titleRow.number}:P${titleRow.number}`);

    const subTitleRow = sheet.addRow([`Thời điểm xuất: ${new Date().toLocaleDateString('vi-VN')} | Tổng số hồ sơ: ${records.length}`]);
    subTitleRow.font = { name: 'Times New Roman', size: 10, italic: true };
    subTitleRow.alignment = { horizontal: 'center' };
    sheet.mergeCells(`A${subTitleRow.number}:P${subTitleRow.number}`);

    sheet.addRow([]);

    // Table Header
    const headerRow = sheet.addRow([
      'STT', 'Mã thiết bị', 'Tên trang thiết bị', 'Khoa / Phòng sử dụng', 'Khối quản lý',
      'Ngày báo hỏng', 'Người đề nghị', 'Nguồn sửa chữa', 'Số hợp đồng', 'Phân loại sửa chữa',
      'Mô tả sự cố hư hỏng', 'Cán bộ kỹ thuật / Tiếp nhận', 'Công ty / Đơn vị sửa chữa',
      'Kinh phí (VNĐ)', 'Nguồn kinh phí', 'Trạng thái'
    ]);
    headerRow.height = 28;
    headerRow.font = { name: 'Times New Roman', size: 10, bold: true };
    headerRow.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    headerRow.eachCell(c => {
      c.border = THIN_BORDER;
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    });

    sheet.columns = [
      { key: 'stt', width: 6 },
      { key: 'code', width: 14 },
      { key: 'name', width: 26 },
      { key: 'dept', width: 20 },
      { key: 'unit', width: 14 },
      { key: 'date', width: 12 },
      { key: 'requester', width: 16 },
      { key: 'repairSource', width: 22 },
      { key: 'contractNo', width: 18 },
      { key: 'repairCategory', width: 24 },
      { key: 'issue', width: 28 },
      { key: 'tech', width: 18 },
      { key: 'vendor', width: 22 },
      { key: 'cost', width: 15 },
      { key: 'source', width: 18 },
      { key: 'status', width: 15 }
    ];

    const dataStart = headerRow.number + 1;
    let currentRow = dataStart;

    records.forEach((r, idx) => {
      const u = (r as any).managingUnit || (r.asset as any)?.managingUnit || 'CNTT';
      const uLabel = u === 'DUOC' ? 'Khoa Dược (TBYT)' : u === 'CNTT' ? 'Tổ CNTT' : 'Phòng TCHC';
      const statusLabel = r.status === 'COMPLETED' ? 'Đã hoàn thành' :
                          r.status === 'IN_PROGRESS' ? 'Đang xử lý' :
                          r.status === 'REJECTED' ? 'Từ chối' : 'Chờ tiếp nhận';
      const srcKey = (r as any).repairSource || 'NGOAI_HOP_DONG';
      const srcLabel = EXPORT_REPAIR_SOURCE_LABELS[srcKey] || srcKey;
      const catKey = (r as any).repairCategory || (r.issueType === 'SOFTWARE' ? 'SUA_CHUA_PHAN_MEM' : 'SUA_CHUA_PHAN_CUNG');
      const catLabel = EXPORT_REPAIR_CATEGORY_LABELS[catKey] || catKey;

      const row = sheet.addRow([
        idx + 1,
        r.asset?.assetCode || '',
        r.asset?.name || '',
        r.department?.name || r.asset?.department?.name || '',
        uLabel,
        r.requestDate ? new Date(r.requestDate).toLocaleDateString('vi-VN') : '',
        r.requestedBy || '',
        srcLabel,
        (r as any).contractNumber || '',
        catLabel,
        r.issueDescription || '',
        r.technicianName || '',
        r.repairVendor || '',
        r.repairCost || 0,
        (r as any).fundingSource || 'Nguồn ngân sách',
        statusLabel
      ]);

      row.font = { name: 'Times New Roman', size: 10 };
      row.getCell(1).alignment = { horizontal: 'center' };
      row.getCell(2).alignment = { horizontal: 'center' };
      row.getCell(6).alignment = { horizontal: 'center' };
      row.getCell(14).alignment = { horizontal: 'right' };
      row.getCell(14).numFmt = '#,##0';
      row.getCell(16).alignment = { horizontal: 'center' };

      row.eachCell(c => { c.border = THIN_BORDER; });
      currentRow++;
    });

    // Total row
    const totalRow = sheet.addRow([
      'Tổng cộng', '', '', '', '', '', '', '', '', '', '', '', '',
      { formula: `SUM(N${dataStart}:N${currentRow - 1})` },
      '', ''
    ]);
    totalRow.font = { name: 'Times New Roman', size: 11, bold: true };
    sheet.mergeCells(`A${totalRow.number}:M${totalRow.number}`);
    totalRow.getCell(1).alignment = { horizontal: 'center' };
    totalRow.getCell(14).numFmt = '#,##0';
    totalRow.getCell(14).alignment = { horizontal: 'right' };
    totalRow.eachCell(c => { c.border = DOUBLE_BOTTOM_BORDER; });

    // Signature Block
    sheet.addRow([]);
    sheet.addRow([]);

    const sigDateRow = sheet.addRow(['', '', '', '', '', '', '', '', '', '', '', '', 'Đà Nẵng, ngày      tháng      năm 2026', '', '', '']);
    sigDateRow.font = { name: 'Times New Roman', size: 10, italic: true };
    sheet.mergeCells(`M${sigDateRow.number}:P${sigDateRow.number}`);
    sigDateRow.getCell(13).alignment = { horizontal: 'center' };

    const sigTitleRow = sheet.addRow([
      'NGƯỜI LẬP BIỂU', '', '', '', '',
      'PHỤ TRÁCH ĐƠN VỊ KỸ THUẬT', '', '', '', '',
      'BAN GIÁM ĐỐC', '', '', '', '', ''
    ]);
    sigTitleRow.font = { name: 'Times New Roman', size: 10, bold: true };
    sheet.mergeCells(`A${sigTitleRow.number}:E${sigTitleRow.number}`);
    sheet.mergeCells(`F${sigTitleRow.number}:J${sigTitleRow.number}`);
    sheet.mergeCells(`K${sigTitleRow.number}:P${sigTitleRow.number}`);
    sigTitleRow.eachCell(c => { c.alignment = { horizontal: 'center' }; });

    const sigNoteRow = sheet.addRow([
      '(Ký, ghi rõ họ tên)', '', '', '', '',
      '(Ký, ghi rõ họ tên)', '', '', '', '',
      '(Ký, ghi rõ họ tên, đóng dấu)', '', '', '', '', ''
    ]);
    sigNoteRow.font = { name: 'Times New Roman', size: 9, italic: true };
    sheet.mergeCells(`A${sigNoteRow.number}:E${sigNoteRow.number}`);
    sheet.mergeCells(`F${sigNoteRow.number}:J${sigNoteRow.number}`);
    sheet.mergeCells(`K${sigNoteRow.number}:P${sigNoteRow.number}`);
    sigNoteRow.eachCell(c => { c.alignment = { horizontal: 'center' }; });

    await sendWorkbookBuffer(res, workbook, `DanhSach_BaoHong_SuaChua_${sortBy}_2026.xlsx`);
  } catch (error) {
    console.error('Export Maintenance error:', error);
    res.status(500).json({ error: 'Error exporting maintenance Excel sheet' });
  }
});

// 4. Xuất danh sách Hiệu chuẩn, Thử nghiệm, Kiểm định TBYT (Excel chuẩn CDC Đà Nẵng có sắp xếp theo chỉ định)
router.get('/calibrations', requireAuth, async (req: any, res) => {
  try {
    const { serviceType, result, location, sortBy = 'date', sortOrder = 'asc' } = req.query;
    const where: any = {};
    const unitScope = getManagingUnitForRole(req.user?.role);

    if (result && result !== 'ALL') where.result = result;
    if (serviceType && serviceType !== 'ALL') where.serviceType = serviceType;
    if (req.user?.role === 'DEPARTMENT' && req.user.departmentId) {
      where.asset = { departmentId: req.user.departmentId };
    } else if (unitScope) {
      where.asset = {
        OR: [{ managingUnit: unitScope }, ...(unitScope === 'DUOC' ? [{ categoryId: 1 }] : [])],
      };
    }

    let records = await prisma.calibrationRecord.findMany({
      where,
      include: {
        asset: {
          include: { department: true, category: true }
        }
      },
      orderBy: { calibrationDate: 'desc' }
    });

    if (location && location !== 'ALL') {
      records = records.filter(r => (r as any).departmentLocation?.includes(location as string));
    }

    // Dynamic sorting by user-specified criteria
    const isAsc = sortOrder === 'asc';
    records.sort((a: any, b: any) => {
      let comparison = 0;
      if (sortBy === 'fundingSource') {
        comparison = ((a as any).fundingSource || '').localeCompare((b as any).fundingSource || '', 'vi');
      } else if (sortBy === 'result') {
        comparison = (a.result || '').localeCompare(b.result || '');
      } else if (sortBy === 'serviceType') {
        comparison = (a.serviceType || '').localeCompare(b.serviceType || '');
      } else if (sortBy === 'decisionNumber') {
        comparison = ((a as any).decisionNumber || '').localeCompare((b as any).decisionNumber || '');
      } else if (sortBy === 'location') {
        const lA = (a as any).departmentLocation || a.asset?.department?.name || '';
        const lB = (b as any).departmentLocation || b.asset?.department?.name || '';
        comparison = lA.localeCompare(lB, 'vi');
      } else if (sortBy === 'assetCode') {
        const cA = a.asset?.assetCode || '';
        const cB = b.asset?.assetCode || '';
        comparison = cA.localeCompare(cB, undefined, { numeric: true, sensitivity: 'base' });
      } else if (sortBy === 'nextDate') {
        const tA = a.nextCalibrationDate ? new Date(a.nextCalibrationDate).getTime() : 0;
        const tB = b.nextCalibrationDate ? new Date(b.nextCalibrationDate).getTime() : 0;
        comparison = tA - tB;
      } else if (sortBy === 'cost') {
        comparison = ((a as any).cost || 0) - ((b as any).cost || 0);
      } else {
        comparison = new Date(a.calibrationDate).getTime() - new Date(b.calibrationDate).getTime();
      }
      return isAsc ? comparison : -comparison;
    });

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('HieuChuan_TBYT', {
      views: [{ showGridLines: true }]
    });

    sheet.pageSetup = {
      orientation: 'landscape',
      paperSize: 9,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 }
    };

    // Header
    const r1 = sheet.addRow(['TRUNG TÂM KIỂM SOÁT BỆNH TẬT THÀNH PHỐ ĐÀ NẴNG', '', '', '', '', '', '', '', '', '', '', '', 'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM']);
    r1.font = { name: 'Times New Roman', size: 10, bold: true };
    sheet.mergeCells('A1:F1');
    sheet.mergeCells('G1:M1');
    r1.getCell(7).alignment = { horizontal: 'center' };

    const r2 = sheet.addRow(['KHOA DƯỢC - VẬT TƯ Y TẾ', '', '', '', '', '', '', '', '', '', '', '', 'Độc lập - Tự do - Hạnh phúc']);
    r2.font = { name: 'Times New Roman', size: 10, italic: true };
    sheet.mergeCells('A2:F2');
    sheet.mergeCells('G2:M2');
    r2.getCell(7).alignment = { horizontal: 'center' };

    sheet.addRow([]);

    const titleRow = sheet.addRow(['BẢNG THEO DÕI THỜI GIAN HIỆU CHUẨN, THỬ NGHIỆM, KIỂM ĐỊNH, KIỂM XẠ MÁY MÓC, TBYT NĂM 2026']);
    titleRow.font = { name: 'Times New Roman', size: 13, bold: true };
    titleRow.alignment = { horizontal: 'center' };
    sheet.mergeCells(`A${titleRow.number}:M${titleRow.number}`);

    const subTitleRow = sheet.addRow(['(Theo Quyết định số 34/QĐ-TTKSBT ngày 27/01/2026 - Đánh giá tiêu chuẩn ISO 17025)']);
    subTitleRow.font = { name: 'Times New Roman', size: 10, italic: true };
    subTitleRow.alignment = { horizontal: 'center' };
    sheet.mergeCells(`A${subTitleRow.number}:M${subTitleRow.number}`);

    sheet.addRow([]);

    // Table Header
    const headerRow = sheet.addRow([
      'STT', 'Mã TBYT', 'Tên thiết bị y tế', 'Bộ phận sử dụng', 'Loại hình',
      'Đơn vị thực hiện', 'Ngày thực hiện', 'Hạn hiệu chuẩn kế tiếp', 'Kinh phí (VNĐ)',
      'Nguồn kinh phí', 'Số quyết định', 'Tình trạng sau HC', 'Người nghiệm thu'
    ]);
    headerRow.height = 28;
    headerRow.font = { name: 'Times New Roman', size: 10, bold: true };
    headerRow.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    headerRow.eachCell(c => {
      c.border = THIN_BORDER;
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    });

    sheet.columns = [
      { key: 'stt', width: 6 },
      { key: 'code', width: 14 },
      { key: 'name', width: 30 },
      { key: 'dept', width: 20 },
      { key: 'type', width: 15 },
      { key: 'vendor', width: 24 },
      { key: 'date', width: 13 },
      { key: 'nextDate', width: 14 },
      { key: 'cost', width: 16 },
      { key: 'source', width: 18 },
      { key: 'decision', width: 20 },
      { key: 'status', width: 15 },
      { key: 'members', width: 24 }
    ];

    const dataStart = headerRow.number + 1;
    let currentRow = dataStart;

    records.forEach((r, idx) => {
      const typeLabel = r.serviceType === 'THU_NGHIEM' ? 'Thử nghiệm' :
                        r.serviceType === 'KIEM_DINH' ? 'Kiểm định' :
                        r.serviceType === 'KIEM_XA' ? 'Kiểm xạ' : 'Hiệu chuẩn';

      const row = sheet.addRow([
        idx + 1,
        r.asset?.assetCode || '',
        r.asset?.name || '',
        (r as any).departmentLocation || r.asset?.department?.name || '',
        typeLabel,
        r.vendor || 'TT SMETES',
        r.calibrationDate ? new Date(r.calibrationDate).toLocaleDateString('vi-VN') : '',
        r.nextCalibrationDate ? new Date(r.nextCalibrationDate).toLocaleDateString('vi-VN') : '',
        (r as any).cost || 0,
        (r as any).fundingSource || 'Thu sự nghiệp',
        (r as any).decisionNumber || '',
        (r as any).deviceStatusAfter || (r.result === 'PASS' ? 'Tốt' : 'Không đạt'),
        (r as any).acceptanceMembers || r.performedBy || ''
      ]);

      row.font = { name: 'Times New Roman', size: 10 };
      row.getCell(1).alignment = { horizontal: 'center' };
      row.getCell(2).alignment = { horizontal: 'center' };
      row.getCell(5).alignment = { horizontal: 'center' };
      row.getCell(7).alignment = { horizontal: 'center' };
      row.getCell(8).alignment = { horizontal: 'center' };
      row.getCell(9).alignment = { horizontal: 'right' };
      row.getCell(9).numFmt = '#,##0';
      row.getCell(12).alignment = { horizontal: 'center' };

      row.eachCell(c => { c.border = THIN_BORDER; });
      currentRow++;
    });

    // Total row
    const totalRow = sheet.addRow([
      'Tổng cộng', '', '', '', '', '', '', '',
      { formula: `SUM(I${dataStart}:I${currentRow - 1})` },
      '', '', '', ''
    ]);
    totalRow.font = { name: 'Times New Roman', size: 11, bold: true };
    sheet.mergeCells(`A${totalRow.number}:H${totalRow.number}`);
    totalRow.getCell(1).alignment = { horizontal: 'center' };
    totalRow.getCell(9).numFmt = '#,##0';
    totalRow.getCell(9).alignment = { horizontal: 'right' };
    totalRow.eachCell(c => { c.border = DOUBLE_BOTTOM_BORDER; });

    // Signature Block
    sheet.addRow([]);
    sheet.addRow([]);

    const sigDateRow = sheet.addRow(['', '', '', '', '', '', '', '', '', '', 'Đà Nẵng, ngày      tháng      năm 2026', '', '']);
    sigDateRow.font = { name: 'Times New Roman', size: 10, italic: true };
    sheet.mergeCells(`K${sigDateRow.number}:M${sigDateRow.number}`);
    sigDateRow.getCell(11).alignment = { horizontal: 'center' };

    const sigTitleRow = sheet.addRow([
      'NGƯỜI LẬP BIỂU', '', '', '',
      'TRƯỞNG KHOA DƯỢC - VTYT', '', '', '',
      'BAN GIÁM ĐỐC', '', '', '', ''
    ]);
    sigTitleRow.font = { name: 'Times New Roman', size: 10, bold: true };
    sheet.mergeCells(`A${sigTitleRow.number}:D${sigTitleRow.number}`);
    sheet.mergeCells(`E${sigTitleRow.number}:H${sigTitleRow.number}`);
    sheet.mergeCells(`I${sigTitleRow.number}:M${sigTitleRow.number}`);
    sigTitleRow.eachCell(c => { c.alignment = { horizontal: 'center' }; });

    const sigNoteRow = sheet.addRow([
      '(Ký, ghi rõ họ tên)', '', '', '',
      '(Ký, ghi rõ họ tên)', '', '', '',
      '(Ký, ghi rõ họ tên, đóng dấu)', '', '', '', ''
    ]);
    sigNoteRow.font = { name: 'Times New Roman', size: 9, italic: true };
    sheet.mergeCells(`A${sigNoteRow.number}:D${sigNoteRow.number}`);
    sheet.mergeCells(`E${sigNoteRow.number}:H${sigNoteRow.number}`);
    sheet.mergeCells(`I${sigNoteRow.number}:M${sigNoteRow.number}`);
    sigNoteRow.eachCell(c => { c.alignment = { horizontal: 'center' }; });

    await sendWorkbookBuffer(res, workbook, `BangTheoDoi_HieuChuan_TBYT_${sortBy}_2026.xlsx`);
  } catch (error) {
    console.error('Export Calibration error:', error);
    res.status(500).json({ error: 'Error exporting calibration Excel sheet' });
  }
});

const VOUCHER_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FF334155' } },
  left: { style: 'thin', color: { argb: 'FF334155' } },
  bottom: { style: 'thin', color: { argb: 'FF334155' } },
  right: { style: 'thin', color: { argb: 'FF334155' } },
};

const UNIT_LABELS_EXPORT: Record<string, string> = {
  CNTT: 'Tổ CNTT (Công nghệ thông tin)',
  DUOC: 'Khoa Dược (Trang thiết bị Y tế)',
  TCHC: 'Phòng Tổ chức Hành chính (Nội thất / Cơ điện / Khác)',
};

function formatVietnameseDateLine(dateValue?: Date | string | null): string {
  const parsed = parseVoucherDate(dateValue);
  if (!parsed) return 'Ngày ...... tháng ...... năm ......';
  const dd = String(parsed.getDate()).padStart(2, '0');
  const mm = String(parsed.getMonth() + 1).padStart(2, '0');
  const yyyy = parsed.getFullYear();
  return `Ngày ${dd} tháng ${mm} năm ${yyyy}`;
}

/** Populates a single worksheet matching CDC Da Nang Mau so C30-HD (receipt) or C31-HD (issue). */
function populateOfficialVoucherSheet(
  ws: ExcelJS.Worksheet,
  asset: any,
  voucherType: 'C30' | 'C31'
): void {
  const isReceipt = voucherType === 'C30';
  const lastCol = isReceipt ? 8 : 7;
  const lastColLetter = isReceipt ? 'H' : 'G';
  const rightHeaderStart = isReceipt ? 'E' : 'D';

  ws.pageSetup = {
    paperSize: 9,
    orientation: 'portrait',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 1,
    margins: { left: 0.45, right: 0.45, top: 0.5, bottom: 0.5, header: 0.25, footer: 0.25 },
  };

  ws.columns = isReceipt
    ? [
        { width: 7 },
        { width: 42 },
        { width: 15 },
        { width: 10 },
        { width: 12 },
        { width: 12 },
        { width: 15 },
        { width: 16 },
      ]
    : [
        { width: 7 },
        { width: 48 },
        { width: 11 },
        { width: 13 },
        { width: 13 },
        { width: 15 },
        { width: 16 },
      ];

  const baseFont: Partial<ExcelJS.Font> = { name: 'Times New Roman', size: 11 };

  // Row 1-2: Unit & Form code header
  ws.mergeCells('A1:C1');
  ws.getCell('A1').value = 'Đơn vị: Trung tâm Kiểm soát bệnh tật TP Đà Nẵng';
  ws.getCell('A1').font = { ...baseFont, bold: true };

  ws.mergeCells(`${rightHeaderStart}1:${lastColLetter}1`);
  ws.getCell(`${rightHeaderStart}1`).value = isReceipt ? 'Mẫu số C30 - HD' : 'Mẫu số C31 - HD';
  ws.getCell(`${rightHeaderStart}1`).font = { ...baseFont, bold: true };
  ws.getCell(`${rightHeaderStart}1`).alignment = { horizontal: 'center' };

  ws.mergeCells('A2:C2');
  ws.getCell('A2').value = 'Mã QHNS: 1127644';
  ws.getCell('A2').font = { ...baseFont, bold: true };

  ws.mergeCells(`${rightHeaderStart}2:${lastColLetter}2`);
  ws.getCell(`${rightHeaderStart}2`).value = '(Ban hành kèm theo thông tư 107/2017/TT-BTC 24/11/2017)';
  ws.getCell(`${rightHeaderStart}2`).font = { ...baseFont, italic: true, size: 10 };
  ws.getCell(`${rightHeaderStart}2`).alignment = { horizontal: 'center' };

  // Row 4-6: Title, date, voucher number
  const targetDate = isReceipt ? asset.receiptDate : asset.issueDate;
  const voucherCode = isReceipt ? asset.receiptVoucherCode : asset.issueVoucherCode;

  ws.mergeCells(`A4:${lastColLetter}4`);
  ws.getCell('A4').value = isReceipt ? 'PHIẾU NHẬP KHO' : 'PHIẾU XUẤT KHO';
  ws.getCell('A4').font = { name: 'Times New Roman', size: 15, bold: true };
  ws.getCell('A4').alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(4).height = 24;

  ws.mergeCells(`A5:${lastColLetter}5`);
  ws.getCell('A5').value = formatVietnameseDateLine(targetDate);
  ws.getCell('A5').font = { ...baseFont };
  ws.getCell('A5').alignment = { horizontal: 'center' };

  ws.mergeCells(`A6:${lastColLetter}6`);
  ws.getCell('A6').value = `Số: ${voucherCode || '................'}`;
  ws.getCell('A6').font = { ...baseFont, bold: true };
  ws.getCell('A6').alignment = { horizontal: 'center' };

  // Row 8-10: Participant & warehouse details
  ws.mergeCells(`A8:${lastColLetter}8`);
  ws.getCell('A8').value = isReceipt
    ? `- Họ tên người giao: ${asset.delivererName || '................................'}          Địa chỉ (bộ phận): ${asset.delivererUnit || '........................'}`
    : `- Họ tên người nhận hàng: ${asset.receiverName || '................................'}          Địa chỉ BP: ${asset.receiverUnit || asset.department?.name || '........................'}`;
  ws.getCell('A8').font = baseFont;
  ws.getRow(8).height = 20;

  ws.mergeCells(`A9:${lastColLetter}9`);
  ws.getCell('A9').value = isReceipt
    ? `- Theo ${asset.receiptBasis || (asset.supplierName ? `Biên bản bàn giao hàng hoá giữa Trung tâm Kiểm soát bệnh tật TP Đà Nẵng và ${asset.supplierName}` : 'Biên bản bàn giao hàng hoá ................................................')}`
    : `- Lý do xuất kho: ${asset.issueReason || 'Theo đề nghị của bộ phận sử dụng để phục vụ công tác chuyên môn.'}`;
  ws.getCell('A9').font = baseFont;
  ws.getCell('A9').alignment = { wrapText: true, vertical: 'top' };
  ws.getRow(9).height = 30;

  ws.mergeCells(`A10:${lastColLetter}10`);
  ws.getCell('A10').value = isReceipt
    ? `Nhập tại kho: ${asset.receiptWarehouse || '................'}, Địa điểm: ${asset.receiptWarehouseLocation || '118 Lê Đình Lý, Thanh Khê, Đà Nẵng'}`
    : `- Xuất tại kho: ${asset.issueWarehouse || asset.receiptWarehouse || '................'}          Địa điểm: ${asset.issueWarehouseLocation || asset.receiptWarehouseLocation || '118 Lê Đình Lý, Thanh Khê, Đà Nẵng'}`;
  ws.getCell('A10').font = baseFont;
  ws.getRow(10).height = 20;

  // Row 12-14: Table header
  const colIdx = isReceipt
    ? { stt: 1, name: 2, code: 3, uom: 4, docQty: 5, actQty: 6, price: 7, total: 8 }
    : { stt: 1, name: 2, code: null as number | null, uom: 3, docQty: 4, actQty: 5, price: 6, total: 7 };

  const mergeVerticalHeader = (col: number, label: string) => {
    ws.mergeCells(12, col, 13, col);
    const c = ws.getCell(12, col);
    c.value = label;
    c.font = { ...baseFont, bold: true };
    c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  };

  mergeVerticalHeader(colIdx.stt, 'Số TT');
  mergeVerticalHeader(colIdx.name, 'Tên, nhãn hiệu, quy cách, phẩm chất');
  if (colIdx.code) mergeVerticalHeader(colIdx.code, 'Mã số');
  mergeVerticalHeader(colIdx.uom, 'Đơn vị tính');
  mergeVerticalHeader(colIdx.price, 'Đơn giá');
  mergeVerticalHeader(colIdx.total, 'Thành tiền');

  ws.mergeCells(12, colIdx.docQty, 12, colIdx.actQty);
  const qtyGroupCell = ws.getCell(12, colIdx.docQty);
  qtyGroupCell.value = 'Số lượng';
  qtyGroupCell.font = { ...baseFont, bold: true };
  qtyGroupCell.alignment = { horizontal: 'center', vertical: 'middle' };

  ws.getCell(13, colIdx.docQty).value = 'Theo chứng từ';
  ws.getCell(13, colIdx.docQty).font = { ...baseFont, bold: true, size: 10 };
  ws.getCell(13, colIdx.docQty).alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };

  ws.getCell(13, colIdx.actQty).value = isReceipt ? 'Thực nhập' : 'Thực Xuất';
  ws.getCell(13, colIdx.actQty).font = { ...baseFont, bold: true, size: 10 };
  ws.getCell(13, colIdx.actQty).alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };

  ws.getRow(12).height = 20;
  ws.getRow(13).height = 28;

  const colLetters = isReceipt
    ? ['A', 'B', 'C', 'D', '1', '2', '3', '4']
    : ['A', 'B', 'D', '1', '2', '3', '4'];
  colLetters.forEach((lbl, idx) => {
    const c = ws.getCell(14, idx + 1);
    c.value = lbl;
    c.font = { ...baseFont, bold: true, size: 10 };
    c.alignment = { horizontal: 'center', vertical: 'middle' };
  });
  ws.getRow(14).height = 18;

  // Row 15: Asset line item
  const specText = combineAssetSpecsText(asset.specifications, asset.hardwareSpecs);
  const descLines = [
    `${asset.name || ''}${asset.model ? ` (${asset.model})` : ''}`.trim(),
    specText || '',
    asset.serialNumber ? `Serial: ${asset.serialNumber}` : '',
    asset.manufacturer ? `Hãng/Nước SX: ${asset.manufacturer}` : '',
    asset.note ? `Ghi chú: ${asset.note}` : '',
  ].filter(Boolean);
  const description = descLines.join('\n');

  const actualQty = asset.actualQuantity ?? asset.bookQuantity ?? 1;
  const docQty = isReceipt
    ? asset.receiptDocQty ?? asset.bookQuantity ?? actualQty
    : asset.issueDocQty ?? asset.bookQuantity ?? actualQty;
  const unitPrice = Number(asset.originalPrice) || 0;
  const lineTotal = unitPrice * actualQty;

  ws.getCell(15, colIdx.stt).value = 1;
  ws.getCell(15, colIdx.stt).alignment = { horizontal: 'center', vertical: 'middle' };

  ws.getCell(15, colIdx.name).value = description;
  ws.getCell(15, colIdx.name).alignment = { horizontal: 'left', vertical: 'top', wrapText: true };

  if (colIdx.code) {
    ws.getCell(15, colIdx.code).value = asset.assetCode || '';
    ws.getCell(15, colIdx.code).alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  }

  ws.getCell(15, colIdx.uom).value = asset.unitOfMeasure || 'Cái';
  ws.getCell(15, colIdx.uom).alignment = { horizontal: 'center', vertical: 'middle' };

  ws.getCell(15, colIdx.docQty).value = docQty;
  ws.getCell(15, colIdx.docQty).alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getCell(15, colIdx.docQty).numFmt = '0';

  ws.getCell(15, colIdx.actQty).value = actualQty;
  ws.getCell(15, colIdx.actQty).alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getCell(15, colIdx.actQty).numFmt = '0';

  ws.getCell(15, colIdx.price).value = unitPrice;
  ws.getCell(15, colIdx.price).alignment = { horizontal: 'right', vertical: 'middle' };
  ws.getCell(15, colIdx.price).numFmt = '#,##0';

  ws.getCell(15, colIdx.total).value = lineTotal;
  ws.getCell(15, colIdx.total).alignment = { horizontal: 'right', vertical: 'middle' };
  ws.getCell(15, colIdx.total).numFmt = '#,##0';

  for (let c = 1; c <= lastCol; c++) {
    ws.getCell(15, c).font = baseFont;
  }
  const estimatedLines = Math.max(4, description.split('\n').reduce((sum, l) => sum + Math.max(1, Math.ceil(l.length / 46)), 0));
  ws.getRow(15).height = Math.max(60, Math.min(260, estimatedLines * 15 + 10));

  // Row 16: Total row
  ws.mergeCells(16, 1, 16, lastCol - 1);
  ws.getCell(16, 1).value = 'TỔNG CỘNG';
  ws.getCell(16, 1).font = { ...baseFont, bold: true };
  ws.getCell(16, 1).alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getCell(16, lastCol).value = lineTotal;
  ws.getCell(16, lastCol).font = { ...baseFont, bold: true };
  ws.getCell(16, lastCol).alignment = { horizontal: 'right', vertical: 'middle' };
  ws.getCell(16, lastCol).numFmt = '#,##0';
  ws.getRow(16).height = 22;

  for (let r = 12; r <= 16; r++) {
    for (let c = 1; c <= lastCol; c++) {
      ws.getCell(r, c).border = VOUCHER_BORDER;
    }
  }

  // Row 18-19: Amount in words & attached docs
  const words = numberToVietnameseWords(lineTotal);
  ws.mergeCells(`A18:${lastColLetter}18`);
  ws.getCell('A18').value = `Tổng số tiền (${isReceipt ? 'VBC' : 'viết bằng chữ'}): ${words || '................................................'}`;
  ws.getCell('A18').font = baseFont;
  ws.getRow(18).height = 20;

  const attachedText = isReceipt ? asset.receiptAttachedDocs : asset.issueAttachedDocs;
  ws.mergeCells(`A19:${lastColLetter}19`);
  ws.getCell('A19').value = `Số chứng từ ${isReceipt ? 'gốc ' : ''}kèm theo: ${attachedText || '........................................................................................'}`;
  ws.getCell('A19').font = baseFont;
  ws.getRow(19).height = 20;

  // Signature block
  let sigRow = 21;
  if (!isReceipt) {
    ws.mergeCells(21, colIdx.docQty, 21, lastCol);
    ws.getCell(21, colIdx.docQty).value = formatVietnameseDateLine(targetDate);
    ws.getCell(21, colIdx.docQty).font = { ...baseFont, italic: true };
    ws.getCell(21, colIdx.docQty).alignment = { horizontal: 'center' };
    sigRow = 22;
  }

  const signers = isReceipt
    ? [
        { startCol: 1, endCol: 2, title: 'Người lập', name: asset.voucherCreatorName || '' },
        { startCol: 3, endCol: 4, title: 'Thủ kho', name: asset.warehouseKeeper || '' },
        { startCol: 5, endCol: 6, title: 'Kế toán trưởng', name: asset.chiefAccountantName || '' },
        { startCol: 7, endCol: 8, title: 'Thủ trưởng đơn vị', name: asset.directorName || '' },
      ]
    : [
        { startCol: 1, endCol: 2, title: 'Người lập', name: asset.voucherCreatorName || '' },
        { startCol: 3, endCol: 3, title: 'Người nhận hàng', name: asset.receiverName || '' },
        { startCol: 4, endCol: 5, title: 'Thủ kho', name: asset.warehouseKeeper || '' },
        { startCol: 6, endCol: 6, title: 'Kế toán trưởng', name: asset.chiefAccountantName || '' },
        { startCol: 7, endCol: 7, title: 'Thủ trưởng đơn vị', name: asset.directorName || '' },
      ];

  ws.getRow(sigRow).height = 22;
  ws.getRow(sigRow + 4).height = 22;
  for (const s of signers) {
    if (s.endCol > s.startCol) {
      ws.mergeCells(sigRow, s.startCol, sigRow, s.endCol);
      ws.mergeCells(sigRow + 4, s.startCol, sigRow + 4, s.endCol);
    }
    const titleCell = ws.getCell(sigRow, s.startCol);
    titleCell.value = s.title;
    titleCell.font = { ...baseFont, bold: true };
    titleCell.alignment = { horizontal: 'center', vertical: 'middle' };

    const nameCell = ws.getCell(sigRow + 4, s.startCol);
    nameCell.value = s.name;
    nameCell.font = { ...baseFont, bold: true };
    nameCell.alignment = { horizontal: 'center', vertical: 'middle' };
  }
}

async function sendWorkbookBuffer(res: any, workbook: ExcelJS.Workbook, filename: string) {
  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename=${filename}`);
  res.setHeader('Content-Length', String(buffer.length));
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).send(buffer);
}

// Export official C30-HD (Phiếu nhập kho) or C31-HD (Phiếu xuất kho) Excel for an asset
router.get('/voucher/:id', requireAuth, async (req: any, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) return res.status(400).json({ error: 'ID tài sản không hợp lệ.' });

    const asset = await prisma.asset.findUnique({
      where: { id },
      include: { category: true, department: true },
    });
    if (!asset) return res.status(404).json({ error: 'Không tìm thấy tài sản.' });
    if (!canAccessAssetRecord(req.user, asset)) {
      return res.status(403).json({ error: 'Bạn không có quyền xuất chứng từ tài sản này.' });
    }

    const rawType = String(req.query.type || 'C30').trim().toUpperCase();
    const voucherType: 'C30' | 'C31' = rawType === 'C31' || rawType === 'ISSUE' ? 'C31' : 'C30';

    const workbook = new ExcelJS.Workbook();
    const sheetName = voucherType === 'C30' ? 'PhieuNhapKho_C30HD' : 'PhieuXuatKho_C31HD';
    const ws = workbook.addWorksheet(sheetName);
    populateOfficialVoucherSheet(ws, asset, voucherType);

    const safeCode = (asset.assetCode || `TS-${asset.id}`).replace(/[^a-zA-Z0-9_-]/g, '_');
    const filePrefix = voucherType === 'C30' ? 'PhieuNhapKho_C30HD' : 'PhieuXuatKho_C31HD';
    await sendWorkbookBuffer(res, workbook, `${filePrefix}_${safeCode}.xlsx`);
  } catch (error) {
    console.error('Export Voucher C30/C31 error:', error);
    res.status(500).json({ error: 'Lỗi xuất phiếu nhập/xuất kho Excel' });
  }
});

// Export comprehensive 2-sheet Excel report for New Assets & Stock Vouchers (C30-HD & C31-HD)
router.get('/new-assets-report', requireAuth, async (req: any, res) => {
  try {
    const where = buildNewAssetsReportWhere(req.query, req.user);
    const rawAssets = await prisma.asset.findMany({
      where,
      include: { category: true, department: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    const assets = filterNewAssetsByVoucherState(rawAssets, req.query.voucherState);

    const workbook = new ExcelJS.Workbook();
    const summarySheet = workbook.addWorksheet('TongHop_TaiSanMoi');
    const detailSheet = workbook.addWorksheet('ChiTiet_C30_C31');

    // Sheet 1: Summary & Breakdowns
    summarySheet.columns = [
      { width: 38 },
      { width: 16 },
      { width: 16 },
      { width: 22 },
      { width: 16 },
      { width: 16 },
      { width: 18 },
    ];
    summarySheet.mergeCells('A1:G1');
    summarySheet.getCell('A1').value = 'TRUNG TÂM KIỂM SOÁT BỆNH TẬT TP ĐÀ NẴNG — BÁO CÁO TÀI SẢN MỚI & CHỨNG TỪ NHẬP/XUẤT KHO';
    summarySheet.getCell('A1').font = { name: 'Times New Roman', size: 13, bold: true, color: { argb: 'FF1E3A8A' } };
    summarySheet.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };
    summarySheet.getRow(1).height = 28;

    summarySheet.mergeCells('A2:G2');
    summarySheet.getCell('A2').value = `Ngày xuất: ${new Date().toLocaleDateString('vi-VN')} | Người xuất: ${req.user?.fullName || req.user?.username || 'Hệ thống'}`;
    summarySheet.getCell('A2').font = { name: 'Times New Roman', size: 10, italic: true };
    summarySheet.getCell('A2').alignment = { horizontal: 'center' };

    let totalQty = 0;
    let totalValue = 0;
    let pendingSign = 0;
    let confirmedImport = 0;
    let confirmedIssue = 0;
    let withRecCode = 0;
    let withIssCode = 0;
    let fullyDocs = 0;

    const unitStats: Record<string, { label: string; count: number; qty: number; value: number; withRec: number; withIss: number; confirmedImport: number; confirmedIssue: number }> = {
      CNTT: { label: UNIT_LABELS_EXPORT.CNTT, count: 0, qty: 0, value: 0, withRec: 0, withIss: 0, confirmedImport: 0, confirmedIssue: 0 },
      DUOC: { label: UNIT_LABELS_EXPORT.DUOC, count: 0, qty: 0, value: 0, withRec: 0, withIss: 0, confirmedImport: 0, confirmedIssue: 0 },
      TCHC: { label: UNIT_LABELS_EXPORT.TCHC, count: 0, qty: 0, value: 0, withRec: 0, withIss: 0, confirmedImport: 0, confirmedIssue: 0 },
    };
    const deptStats = new Map<string, { name: string; count: number; qty: number; value: number; confirmedIss: number }>();

    for (const a of assets) {
      const qty = a.actualQuantity ?? a.bookQuantity ?? 1;
      const lineTotal = (Number(a.originalPrice) || 0) * qty;
      const hasRecCode = Boolean(a.receiptVoucherCode?.trim());
      const hasIssCode = Boolean(a.issueVoucherCode?.trim());
      const isImported = Boolean(a.receiptConfirmedAt);
      const isIssued = Boolean(a.issueConfirmedAt);

      totalQty += qty;
      totalValue += lineTotal;
      if (!isImported && !isIssued) pendingSign += 1;
      if (isImported) confirmedImport += 1;
      if (isIssued) confirmedIssue += 1;
      if (hasRecCode) withRecCode += 1;
      if (hasIssCode) withIssCode += 1;
      if (isImported && isIssued) fullyDocs += 1;

      const uKey = a.managingUnit === 'CNTT' || a.managingUnit === 'DUOC' ? a.managingUnit : 'TCHC';
      unitStats[uKey].count += 1;
      unitStats[uKey].qty += qty;
      unitStats[uKey].value += lineTotal;
      if (hasRecCode) unitStats[uKey].withRec += 1;
      if (hasIssCode) unitStats[uKey].withIss += 1;
      if (isImported) unitStats[uKey].confirmedImport += 1;
      if (isIssued) unitStats[uKey].confirmedIssue += 1;

      const deptName = a.department?.name || 'Chưa phân bổ khoa/phòng';
      const dEntry = deptStats.get(deptName) || { name: deptName, count: 0, qty: 0, value: 0, confirmedIss: 0 };
      dEntry.count += 1;
      dEntry.qty += qty;
      dEntry.value += lineTotal;
      if (isIssued) dEntry.confirmedIss += 1;
      deptStats.set(deptName, dEntry);
    }

    // KPI Block
    const kpiRows: Array<[string, number | string]> = [
      ['Tổng số bản ghi tài sản mới', assets.length],
      ['Tổng số lượng thực tế', totalQty],
      ['Tổng nguyên giá (VNĐ)', totalValue],
      ['Đang chờ ký giấy (chưa nhập chính thức)', pendingSign],
      ['Đã xác nhận Nhập kho chính thức (C30-HD)', confirmedImport],
      ['Đã xác nhận Xuất kho chính thức (C31-HD)', confirmedIssue],
      ['Có số Phiếu nhập kho (C30-HD)', withRecCode],
      ['Có số Phiếu xuất kho (C31-HD)', withIssCode],
      ['Hoàn tất cả Nhập & Xuất kho chính thức', fullyDocs],
    ];
    summarySheet.getCell('A4').value = 'I. TỔNG HỢP CHỈ TIÊU TÀI SẢN MỚI';
    summarySheet.getCell('A4').font = { name: 'Times New Roman', size: 11, bold: true };
    kpiRows.forEach(([label, val], idx) => {
      const r = 5 + idx;
      summarySheet.getCell(r, 1).value = label;
      summarySheet.getCell(r, 2).value = val;
      summarySheet.getCell(r, 1).border = VOUCHER_BORDER;
      summarySheet.getCell(r, 2).border = VOUCHER_BORDER;
      if (idx === 2) summarySheet.getCell(r, 2).numFmt = '#,##0';
    });

    // Unit breakdown table
    const unitHeaderRow = 16;
    summarySheet.getCell(unitHeaderRow - 1, 1).value = 'II. THỐNG KÊ THEO ĐƠN VỊ QUẢN LÝ';
    summarySheet.getCell(unitHeaderRow - 1, 1).font = { name: 'Times New Roman', size: 11, bold: true };
    const unitHeaders = ['Đơn vị quản lý', 'Số tài sản', 'Số lượng', 'Tổng giá trị (VNĐ)', 'Đã nhập kho CT', 'Đã xuất kho CT', 'Có số PNK'];
    unitHeaders.forEach((h, idx) => {
      const cell = summarySheet.getCell(unitHeaderRow, idx + 1);
      cell.value = h;
      cell.font = { name: 'Times New Roman', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
      cell.border = VOUCHER_BORDER;
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
    });
    Object.values(unitStats).forEach((u, idx) => {
      const r = unitHeaderRow + 1 + idx;
      const vals = [u.label, u.count, u.qty, u.value, u.confirmedImport, u.confirmedIssue, u.withRec];
      vals.forEach((v, cIdx) => {
        const cell = summarySheet.getCell(r, cIdx + 1);
        cell.value = v;
        cell.border = VOUCHER_BORDER;
        if (cIdx === 3) cell.numFmt = '#,##0';
      });
    });

    // Department breakdown table
    const deptHeaderRow = unitHeaderRow + 6;
    summarySheet.getCell(deptHeaderRow - 1, 1).value = 'III. THỐNG KÊ THEO KHOA / PHÒNG NHẬN TÀI SẢN';
    summarySheet.getCell(deptHeaderRow - 1, 1).font = { name: 'Times New Roman', size: 11, bold: true };
    const deptHeaders = ['Khoa / Phòng', 'Số tài sản', 'Số lượng', 'Tổng giá trị (VNĐ)', 'Đã xuất kho CT', 'Tỷ lệ xuất (%)'];
    deptHeaders.forEach((h, idx) => {
      const cell = summarySheet.getCell(deptHeaderRow, idx + 1);
      cell.value = h;
      cell.font = { name: 'Times New Roman', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
      cell.border = VOUCHER_BORDER;
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
    });
    Array.from(deptStats.values())
      .sort((a, b) => b.value - a.value)
      .forEach((d, idx) => {
        const r = deptHeaderRow + 1 + idx;
        const pct = d.count > 0 ? Math.round((d.confirmedIss / d.count) * 100) : 0;
        const vals = [d.name, d.count, d.qty, d.value, d.confirmedIss, `${pct}%`];
        vals.forEach((v, cIdx) => {
          const cell = summarySheet.getCell(r, cIdx + 1);
          cell.value = v;
          cell.border = VOUCHER_BORDER;
          if (cIdx === 3) cell.numFmt = '#,##0';
        });
      });

    // Sheet 2: Detailed asset & C30/C31 voucher ledger
    detailSheet.columns = [
      { header: 'STT', key: 'stt', width: 6 },
      { header: 'Mã tài sản', key: 'assetCode', width: 18 },
      { header: 'Tên tài sản', key: 'name', width: 32 },
      { header: 'Đơn vị quản lý', key: 'managingUnit', width: 12 },
      { header: 'Khoa / Phòng', key: 'department', width: 26 },
      { header: 'ĐVT', key: 'uom', width: 9 },
      { header: 'SL thực tế', key: 'qty', width: 11 },
      { header: 'Đơn giá (VNĐ)', key: 'unitPrice', width: 16 },
      { header: 'Thành tiền (VNĐ)', key: 'lineTotal', width: 18 },
      { header: 'Trạng thái hồ sơ kho', key: 'warehouseStatusLabel', width: 24 },
      { header: 'Số PNK (C30)', key: 'receiptVoucherCode', width: 16 },
      { header: 'Ngày PNK', key: 'receiptDate', width: 13 },
      { header: 'XN Nhập kho CT', key: 'receiptConfirmedInfo', width: 24 },
      { header: 'Người giao (C30)', key: 'delivererName', width: 20 },
      { header: 'Nhà cung cấp', key: 'supplierName', width: 26 },
      { header: 'Kho nhập', key: 'receiptWarehouse', width: 14 },
      { header: 'Số PXK (C31)', key: 'issueVoucherCode', width: 16 },
      { header: 'Ngày PXK', key: 'issueDate', width: 13 },
      { header: 'XN Xuất kho CT', key: 'issueConfirmedInfo', width: 24 },
      { header: 'Người nhận (C31)', key: 'receiverName', width: 20 },
      { header: 'Đơn vị nhận', key: 'receiverUnit', width: 24 },
      { header: 'Lý do xuất kho', key: 'issueReason', width: 30 },
      { header: 'Kho xuất', key: 'issueWarehouse', width: 14 },
      { header: 'Thủ kho', key: 'warehouseKeeper', width: 18 },
      { header: 'Người lập', key: 'voucherCreatorName', width: 18 },
      { header: 'Kế toán trưởng', key: 'chiefAccountantName', width: 18 },
      { header: 'Thủ trưởng ĐV', key: 'directorName', width: 18 },
      { header: 'Tóm tắt chứng từ', key: 'summaryText', width: 42 },
    ];

    const headerRow = detailSheet.getRow(1);
    headerRow.font = { name: 'Times New Roman', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
    headerRow.height = 24;
    headerRow.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };

    assets.forEach((a: any, idx: number) => {
      const qty = a.actualQuantity ?? a.bookQuantity ?? 1;
      const unitPrice = Number(a.originalPrice) || 0;
      const wStatusLabel = a.issueConfirmedAt
        ? 'Đã xuất kho chính thức'
        : a.receiptConfirmedAt
        ? 'Đã nhập kho chính thức'
        : 'Chờ ký giấy C30/C31';

      const row = detailSheet.addRow({
        stt: idx + 1,
        assetCode: a.assetCode,
        name: a.name,
        managingUnit: a.managingUnit || 'TCHC',
        department: a.department?.name || 'Chưa phân bổ',
        uom: a.unitOfMeasure || 'Cái',
        qty,
        unitPrice,
        lineTotal: unitPrice * qty,
        warehouseStatusLabel: wStatusLabel,
        receiptVoucherCode: a.receiptVoucherCode || '',
        receiptDate: formatVoucherDateVi(a.receiptDate),
        receiptConfirmedInfo: a.receiptConfirmedAt
          ? `${formatVoucherDateVi(a.receiptConfirmedAt)}${a.receiptConfirmedBy ? ` (${a.receiptConfirmedBy})` : ''}`
          : 'Chờ ký giấy',
        delivererName: a.delivererName || '',
        supplierName: a.supplierName || '',
        receiptWarehouse: a.receiptWarehouse || '',
        issueVoucherCode: a.issueVoucherCode || '',
        issueDate: formatVoucherDateVi(a.issueDate),
        issueConfirmedInfo: a.issueConfirmedAt
          ? `${formatVoucherDateVi(a.issueConfirmedAt)}${a.issueConfirmedBy ? ` (${a.issueConfirmedBy})` : ''}`
          : 'Chờ ký giấy',
        receiverName: a.receiverName || '',
        receiverUnit: a.receiverUnit || a.department?.name || '',
        issueReason: a.issueReason || '',
        issueWarehouse: a.issueWarehouse || '',
        warehouseKeeper: a.warehouseKeeper || '',
        voucherCreatorName: a.voucherCreatorName || '',
        chiefAccountantName: a.chiefAccountantName || '',
        directorName: a.directorName || '',
        summaryText: formatStockVoucherSummary(a),
      });
      row.getCell('unitPrice').numFmt = '#,##0';
      row.getCell('lineTotal').numFmt = '#,##0';
      row.eachCell((cell) => {
        cell.border = VOUCHER_BORDER;
      });
    });

    const totalRow = detailSheet.addRow({
      stt: '',
      assetCode: 'TỔNG CỘNG',
      name: `${assets.length} tài sản`,
      qty: totalQty,
      lineTotal: totalValue,
    });
    totalRow.font = { bold: true };
    totalRow.getCell('lineTotal').numFmt = '#,##0';
    totalRow.eachCell((cell) => {
      cell.border = VOUCHER_BORDER;
    });

    await sendWorkbookBuffer(
      res,
      workbook,
      `BaoCao_TaiSanMoi_NhapXuatKho_${new Date().toISOString().slice(0, 10)}.xlsx`
    );
  } catch (error) {
    console.error('Export New Assets Report error:', error);
    res.status(500).json({ error: 'Lỗi xuất Excel báo cáo tài sản mới' });
  }
});

export default router;

