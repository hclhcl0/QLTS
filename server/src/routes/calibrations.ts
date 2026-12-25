import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { canAccessAssetRecord, getManagingUnitForRole, requireAuth, requireRoles } from '../middleware/auth';

const router = Router();
const prisma = new PrismaClient();
const requireCalibEditor = requireRoles('ADMIN', 'MANAGER_DUOC', 'MANAGER_CNTT', 'MANAGER_TCHC');

router.use(
  requireAuth,
  requireRoles('ADMIN', 'VIEWER', 'MANAGER_DUOC', 'MANAGER_CNTT', 'MANAGER_TCHC', 'DEPARTMENT')
);

function applyCalibrationScope(user: any, baseWhere: any = {}) {
  const where: any = { ...baseWhere };
  const unit = getManagingUnitForRole(user?.role);
  if (user?.role === 'DEPARTMENT' && user.departmentId) {
    where.asset = { ...(where.asset || {}), departmentId: user.departmentId };
  } else if (unit) {
    where.asset = {
      ...(where.asset || {}),
      OR: [
        { managingUnit: unit },
        ...(unit === 'DUOC' ? [{ categoryId: 1 }] : []),
      ],
    };
  }
  return where;
}

// GET /api/calibrations/required-assets - Tài sản được đánh dấu cần Hiệu chuẩn / Kiểm định
router.get('/required-assets', async (req: any, res) => {
  try {
    const where: any = { requiresCalibration: true };
    const unit = getManagingUnitForRole(req.user?.role);
    if (unit) where.managingUnit = unit;
    else if (req.user?.role === 'DEPARTMENT' && req.user?.departmentId) {
      where.departmentId = req.user.departmentId;
    }

    const assets = await prisma.asset.findMany({
      where,
      include: {
        department: true,
        category: true,
        calibrations: {
          orderBy: { calibrationDate: 'desc' },
          take: 1,
        },
      },
      orderBy: { assetCode: 'asc' },
    });
    res.json(assets);
  } catch (error) {
    console.error('Error fetching calibration required assets:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/calibrations/stats/summary - Thống kê tổng hợp Hiệu chuẩn / Thử nghiệm / Kiểm định / Kiểm xạ
router.get('/stats/summary', async (req: any, res) => {
  try {
    const records = await prisma.calibrationRecord.findMany({
      where: applyCalibrationScope(req.user),
    });
    const total = records.length;
    const distinctAssetCount = new Set(records.map(r => r.assetId)).size;
    const hieuChuan = records.filter(r => r.serviceType === 'HIEU_CHUAN').length;
    const thuNghiem = records.filter(r => r.serviceType === 'THU_NGHIEM').length;
    const kiemDinh = records.filter(r => r.serviceType === 'KIEM_DINH').length;
    const kiemXa = records.filter(r => r.serviceType === 'KIEM_XA').length;
    const passCount = records.filter(r => r.result === 'PASS').length;
    const failCount = records.filter(r => r.result === 'FAIL').length;
    const totalCost = records.reduce((sum, r) => sum + (r.cost || 0), 0);

    res.json({
      total,
      distinctAssetCount,
      hieuChuan,
      thuNghiem,
      kiemDinh,
      kiemXa,
      passCount,
      failCount,
      totalCost
    });
  } catch (error) {
    console.error('Error fetching calibration stats:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/calibrations - Danh sách hồ sơ với bộ lọc
router.get('/', async (req: any, res) => {
  const { assetId, result, serviceType, search, departmentLocation } = req.query;
  const where: any = applyCalibrationScope(req.user);
  
  if (assetId) where.assetId = parseInt(assetId as string);
  if (result && result !== 'ALL') where.result = result as string;
  if (serviceType && serviceType !== 'ALL') where.serviceType = serviceType as string;

  try {
    const records = await prisma.calibrationRecord.findMany({
      where,
      include: { 
        asset: { 
          include: { 
            department: true,
            category: true
          } 
        } 
      },
      orderBy: { calibrationDate: 'desc' }
    });

    let filtered = records;
    if (departmentLocation && departmentLocation !== 'ALL') {
      filtered = filtered.filter(r => (r as any).departmentLocation?.includes(departmentLocation as string));
    }
    if (search) {
      const q = (search as string).toLowerCase();
      filtered = filtered.filter(r => 
        r.asset?.name?.toLowerCase().includes(q) ||
        r.asset?.assetCode?.toLowerCase().includes(q) ||
        r.vendor?.toLowerCase().includes(q) ||
        r.performedBy?.toLowerCase().includes(q)
      );
    }

    res.json(filtered);
  } catch (error) {
    console.error('Error fetching calibrations:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/calibrations/upcoming - Danh sách sắp đến hạn hiệu chuẩn
router.get('/upcoming', async (req: any, res) => {
  try {
    const days = parseInt(req.query.days as string) || 60;
    const now = new Date();
    const future = new Date();
    future.setDate(now.getDate() + days);

    const upcoming = await prisma.calibrationRecord.findMany({
      where: applyCalibrationScope(req.user, {
        nextCalibrationDate: {
          gte: now,
          lte: future
        }
      }),
      include: {
        asset: {
          include: {
            department: true
          }
        }
      },
      orderBy: { nextCalibrationDate: 'asc' }
    });

    res.json(upcoming);
  } catch (error) {
    console.error('Error fetching upcoming calibrations:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/calibrations/overdue - Danh sách quá hạn hiệu chuẩn
router.get('/overdue', async (req: any, res) => {
  try {
    const now = new Date();
    const overdue = await prisma.calibrationRecord.findMany({
      where: applyCalibrationScope(req.user, {
        nextCalibrationDate: {
          lt: now
        }
      }),
      include: {
        asset: {
          include: {
            department: true
          }
        }
      },
      orderBy: { nextCalibrationDate: 'asc' }
    });

    res.json(overdue);
  } catch (error) {
    console.error('Error fetching overdue calibrations:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/calibrations/:id
router.get('/:id', async (req: any, res) => {
  try {
    const record = await prisma.calibrationRecord.findUnique({
      where: { id: parseInt(req.params.id) },
      include: { asset: { include: { department: true, category: true } } }
    });
    if (!record) return res.status(404).json({ error: 'Not found' });
    if (req.user?.role === 'DEPARTMENT' && record.asset?.departmentId !== req.user.departmentId) {
      return res.status(403).json({ error: 'Bạn không có quyền xem hồ sơ hiệu chuẩn của khoa khác.' });
    }
    res.json(record);
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/calibrations - Thêm mới hồ sơ hiệu chuẩn / kiểm định
router.post('/', requireCalibEditor, async (req: any, res) => {
  try {
    const {
      assetId, calibrationDate, nextCalibrationDate, performedBy, vendor,
      result, certificateNumber, note, serviceType, servicePackage, cost,
      decisionNumber, acceptanceMembers, fundingSource, deviceStatusAfter,
      departmentLocation, proposalDate, approvalDate
    } = req.body;

    const targetAsset = await prisma.asset.findUnique({
      where: { id: parseInt(assetId) },
      select: { managingUnit: true, departmentId: true },
    });
    if (!targetAsset) return res.status(404).json({ error: 'Không tìm thấy thiết bị' });
    if (!canAccessAssetRecord(req.user, targetAsset)) {
      return res.status(403).json({ error: 'Bạn chỉ được lập hiệu chuẩn cho tài sản thuộc khối phụ trách.' });
    }

    const data: any = {
      assetId: parseInt(assetId),
      calibrationDate: new Date(calibrationDate),
      nextCalibrationDate: nextCalibrationDate ? new Date(nextCalibrationDate) : null,
      performedBy: performedBy || null,
      vendor: vendor || null,
      result: result || 'PASS',
      certificateNumber: certificateNumber || null,
      note: note || null,
      serviceType: serviceType || 'HIEU_CHUAN',
      servicePackage: servicePackage || null,
      cost: cost !== undefined && cost !== '' ? parseFloat(cost) : 0,
      decisionNumber: decisionNumber || null,
      acceptanceMembers: acceptanceMembers || null,
      fundingSource: fundingSource || 'Thu sự nghiệp',
      deviceStatusAfter: deviceStatusAfter || null,
      departmentLocation: departmentLocation || null,
      proposalDate: proposalDate ? new Date(proposalDate) : null,
      approvalDate: approvalDate ? new Date(approvalDate) : null
    };

    const record = await prisma.calibrationRecord.create({
      data,
      include: { asset: { include: { department: true, category: true } } }
    });
    res.status(201).json(record);
  } catch (error) {
    console.error('Error creating calibration:', error);
    res.status(400).json({ error: 'Error creating calibration' });
  }
});

// PUT /api/calibrations/:id - Chỉnh sửa toàn bộ thông tin hồ sơ hiệu chuẩn
router.put('/:id', requireCalibEditor, async (req: any, res) => {
  try {
    const id = parseInt(req.params.id);
    const existing = await prisma.calibrationRecord.findUnique({
      where: { id },
      include: { asset: { select: { managingUnit: true, departmentId: true } } },
    });
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy hồ sơ hiệu chuẩn' });
    if (existing.asset && !canAccessAssetRecord(req.user, existing.asset)) {
      return res.status(403).json({ error: 'Bạn không có quyền sửa hồ sơ hiệu chuẩn ngoài khối phụ trách.' });
    }
    const {
      assetId, calibrationDate, nextCalibrationDate, performedBy, vendor,
      result, certificateNumber, note, serviceType, servicePackage, cost,
      decisionNumber, acceptanceMembers, fundingSource, deviceStatusAfter,
      departmentLocation, proposalDate, approvalDate
    } = req.body;

    const data: any = {};
    if (assetId !== undefined) data.assetId = parseInt(assetId);
    if (calibrationDate !== undefined) data.calibrationDate = new Date(calibrationDate);
    if (nextCalibrationDate !== undefined) data.nextCalibrationDate = nextCalibrationDate ? new Date(nextCalibrationDate) : null;
    if (performedBy !== undefined) data.performedBy = performedBy;
    if (vendor !== undefined) data.vendor = vendor;
    if (result !== undefined) data.result = result;
    if (certificateNumber !== undefined) data.certificateNumber = certificateNumber;
    if (note !== undefined) data.note = note;
    if (serviceType !== undefined) data.serviceType = serviceType;
    if (servicePackage !== undefined) data.servicePackage = servicePackage;
    if (cost !== undefined) data.cost = cost !== '' && cost !== null ? parseFloat(cost) : 0;
    if (decisionNumber !== undefined) data.decisionNumber = decisionNumber;
    if (acceptanceMembers !== undefined) data.acceptanceMembers = acceptanceMembers;
    if (fundingSource !== undefined) data.fundingSource = fundingSource;
    if (deviceStatusAfter !== undefined) data.deviceStatusAfter = deviceStatusAfter;
    if (departmentLocation !== undefined) data.departmentLocation = departmentLocation;
    if (proposalDate !== undefined) data.proposalDate = proposalDate ? new Date(proposalDate) : null;
    if (approvalDate !== undefined) data.approvalDate = approvalDate ? new Date(approvalDate) : null;

    const record = await prisma.calibrationRecord.update({
      where: { id },
      data,
      include: { asset: { include: { department: true, category: true } } }
    });
    res.json(record);
  } catch (error) {
    console.error('Error updating calibration:', error);
    res.status(400).json({ error: 'Lỗi khi cập nhật hồ sơ hiệu chuẩn' });
  }
});

// DELETE /api/calibrations/:id - Xóa hồ sơ hiệu chuẩn
router.delete('/:id', requireCalibEditor, async (req: any, res) => {
  try {
    const id = parseInt(req.params.id);
    const existing = await prisma.calibrationRecord.findUnique({
      where: { id },
      include: { asset: { select: { managingUnit: true, departmentId: true } } },
    });
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy hồ sơ hiệu chuẩn' });
    if (existing.asset && !canAccessAssetRecord(req.user, existing.asset)) {
      return res.status(403).json({ error: 'Bạn không có quyền xóa hồ sơ hiệu chuẩn ngoài khối phụ trách.' });
    }
    await prisma.calibrationRecord.delete({ where: { id } });
    res.json({ message: 'Deleted successfully' });
  } catch (error) {
    console.error('Error deleting calibration:', error);
    res.status(400).json({ error: 'Lỗi khi xóa hồ sơ hiệu chuẩn' });
  }
});

export default router;
