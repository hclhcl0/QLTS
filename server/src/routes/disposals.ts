import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { requireAuth, requireAdmin, requireRoles, getManagingUnitForRole } from '../middleware/auth';

const router = Router();
const prisma = new PrismaClient();

// List all disposal campaigns / notices
router.get('/campaigns', requireAuth, async (req, res) => {
  try {
    const campaigns = await prisma.disposalCampaign.findMany({
      orderBy: { startDate: 'desc' }
    });
    res.json(campaigns);
  } catch (error) {
    console.error('Error fetching disposal campaigns:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Create new disposal campaign / notice
router.post('/campaigns', requireAuth, requireAdmin, async (req: any, res) => {
  try {
    const { title, campaignCode, startDate, endDate, description, issuedBy } = req.body;
    if (!title || !String(title).trim()) {
      return res.status(400).json({ error: 'Vui lòng nhập tiêu đề đợt thanh lý' });
    }
    const parsedStart = startDate ? new Date(startDate) : new Date();
    const parsedEnd = endDate ? new Date(endDate) : null;
    await prisma.disposalCampaign.create({
      data: {
        title: String(title).trim(),
        campaignCode: campaignCode || `TB-TL-${Date.now()}`,
        startDate: Number.isNaN(parsedStart.getTime()) ? new Date() : parsedStart,
        endDate: parsedEnd && !Number.isNaN(parsedEnd.getTime()) ? parsedEnd : null,
        status: 'OPEN',
        description: description || '',
        issuedBy: issuedBy || 'Ban Giám Đốc CDC Đà Nẵng'
      }
    });
    res.status(201).json({ message: 'Tạo thông báo đợt thanh lý thành công' });
  } catch (error) {
    console.error('Error creating campaign:', error);
    res.status(400).json({ error: 'Error creating campaign' });
  }
});

// List all disposal proposals with filtering
router.get('/', requireAuth, async (req: any, res) => {
  try {
    const { status, managingUnit, departmentId } = req.query;
    const disposals = await prisma.disposal.findMany({
      include: {
        asset: { 
          include: { 
            department: true,
            category: true
          } 
        }
      },
      orderBy: { proposedDate: 'desc' }
    });

    let enforcedUnit = managingUnit;
    let enforcedDept = departmentId;

    if (req.user?.role === 'MANAGER_CNTT') {
      enforcedUnit = 'CNTT';
    } else if (req.user?.role === 'MANAGER_DUOC') {
      enforcedUnit = 'DUOC';
    } else if (req.user?.role === 'MANAGER_TCHC') {
      enforcedUnit = 'TCHC';
    } else if (req.user?.role === 'DEPARTMENT' && req.user.departmentId) {
      enforcedDept = req.user.departmentId.toString();
    }

    let filtered = disposals;
    if (status && status !== 'ALL') {
      filtered = filtered.filter(d => d.status === status);
    }
    if (enforcedUnit && enforcedUnit !== 'ALL') {
      filtered = filtered.filter(d => (d.asset as any)?.managingUnit === enforcedUnit);
    }
    if (enforcedDept && enforcedDept !== 'ALL') {
      filtered = filtered.filter(d => d.asset?.departmentId === parseInt(enforcedDept as string));
    }

    res.json(filtered);
  } catch (error) {
    console.error('Error fetching disposals:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Create disposal proposal(s) (submitted by Department / Khoa phòng - supports single, multiple, or detailed items list)
router.post('/', requireAuth, async (req: any, res) => {
  if (req.user?.role === 'VIEWER') {
    return res.status(403).json({ error: 'Tài khoản Chỉ xem không thể gửi đề xuất thanh lý.' });
  }
  try {
    const { assetId, assetIds, items, reason, proposedBy, campaignName, departmentId } = req.body;
    
    // Chuẩn hóa danh sách các mục thanh lý
    let proposalItems: Array<{ assetId: number; reason: string; note?: string | null }> = [];

    if (Array.isArray(items) && items.length > 0) {
      proposalItems = items.map((it: any) => ({
        assetId: parseInt(it.assetId),
        reason: (it.reason || reason || 'Hư hỏng không thể phục hồi, chi phí sửa chữa không hiệu quả kinh tế').trim(),
        note: it.note ? String(it.note).trim() : null
      })).filter(it => !isNaN(it.assetId));
    } else {
      let ids: number[] = [];
      if (Array.isArray(assetIds) && assetIds.length > 0) {
        ids = assetIds.map((id: any) => parseInt(id)).filter((id: number) => !isNaN(id));
      } else if (assetId && !isNaN(parseInt(assetId))) {
        ids = [parseInt(assetId)];
      }
      const defaultReason = reason || 'Hư hỏng không thể phục hồi, chi phí sửa chữa không hiệu quả kinh tế';
      proposalItems = ids.map(id => ({ assetId: id, reason: defaultReason, note: null }));
    }

    if (proposalItems.length === 0) {
      return res.status(400).json({ error: 'Vui lòng chọn ít nhất một thiết bị cần gửi đề xuất thanh lý' });
    }

    const proposer = proposedBy || req.user?.fullName || req.user?.username || 'Cán bộ Khoa/Phòng';
    const dept = departmentId ? parseInt(departmentId) : (req.user?.departmentId || 1);
    const campaign = campaignName || 'Đợt 1/2026 - Rà soát & Thanh lý tài sản đầu năm';

    const createdDisposals: any[] = [];

    for (const item of proposalItems) {
      const disposalData = {
        assetId: item.assetId,
        reason: item.reason,
        proposedBy: proposer,
        status: 'PROPOSED',
        proposedDate: new Date(),
        campaignName: campaign,
        note: item.note || null
      };

      let disposal;
      try {
        disposal = await prisma.disposal.create({ data: disposalData });
      } catch (createErr: any) {
        console.warn(`[Disposal] Standard create failed (${createErr.message}), assigning explicit safe ID...`);
        const maxDisp = await prisma.disposal.findFirst({ orderBy: { id: 'desc' }, select: { id: true } });
        const safeDispId = (maxDisp?.id || 100) + 1;
        disposal = await prisma.disposal.create({
          data: {
            id: safeDispId,
            ...disposalData
          }
        });
      }

      // Update asset status to CHO_THANH_LY
      await prisma.asset.update({
        where: { id: item.assetId },
        data: { status: 'CHO_THANH_LY' }
      }).catch(() => {});

      createdDisposals.push(disposal);
    }

    res.status(201).json({
      message: `Đã gửi bảng tổng hợp đề xuất thanh lý thành công cho ${createdDisposals.length} thiết bị`,
      count: createdDisposals.length,
      disposals: createdDisposals
    });
  } catch (error) {
    console.error('Error proposing disposal:', error);
    res.status(400).json({ error: 'Lỗi khi gửi đề xuất thanh lý' });
  }
});

// Technical Inspection: Record inspection result & assessment by managing unit (Dược / CNTT / TCHC)
router.put('/:id/inspect', requireAuth, requireRoles('ADMIN', 'MANAGER_DUOC', 'MANAGER_CNTT', 'MANAGER_TCHC'), async (req: any, res) => {
  try {
    const disposalId = parseInt(req.params.id);
    const existing = await prisma.disposal.findUnique({
      where: { id: disposalId },
      include: { asset: { select: { managingUnit: true } } },
    });
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy đề xuất thanh lý' });
    const unitScope = getManagingUnitForRole(req.user?.role);
    if (unitScope && existing.asset?.managingUnit !== unitScope) {
      return res.status(403).json({ error: 'Bạn chỉ được giám định kỹ thuật tài sản thuộc khối phụ trách.' });
    }
    const { technicalAssessment, technicalInspector, disposalMethod, disposalPrice, note, decisionNumber, fundingSource } = req.body;

    await prisma.disposal.update({
      where: { id: disposalId },
      data: {
        technicalAssessment: technicalAssessment || 'Hỏng nặng không thể phục hồi, chi phí sửa chữa không hiệu quả',
        technicalInspector: technicalInspector || req.user?.fullName || 'Cán bộ kỹ thuật chuyên trách',
        inspectionDate: new Date(),
        disposalMethod: disposalMethod || 'Bán phế liệu',
        disposalPrice: disposalPrice !== undefined && disposalPrice !== null && disposalPrice !== '' ? parseFloat(disposalPrice) : null,
        decisionNumber: decisionNumber || 'QĐ số 45/QĐ-TTKSBT',
        fundingSource: fundingSource || 'Nộp NSNN / Quỹ PTHĐSN',
        note: note || null,
        status: 'INSPECTED'
      }
    });

    res.json({ message: 'Đã lập biên bản kiểm tra kỹ thuật thành công' });
  } catch (error) {
    console.error('Error inspecting disposal:', error);
    res.status(400).json({ error: 'Lỗi khi lưu kết quả kiểm tra kỹ thuật' });
  }
});

// Approve disposal by Board (Hội đồng thanh lý duyệt)
router.put('/:id/approve', requireAuth, requireAdmin, async (req: any, res) => {
  try {
    const disposal = await prisma.disposal.update({
      where: { id: parseInt(req.params.id) },
      data: { 
        status: 'APPROVED',
        approvedBy: req.body.approvedBy || 'Ông. Nguyễn Đại Vĩnh - Giám đốc',
        approvalDate: new Date()
      }
    });
    res.json(disposal);
  } catch (error) {
    res.status(400).json({ error: 'Error approving disposal' });
  }
});

// Complete disposal: Mark asset as DA_THANH_LY
router.put('/:id/complete', requireAuth, requireAdmin, async (req, res) => {
  try {
    const disposalId = parseInt(req.params.id);
    const disposal = await prisma.disposal.findUnique({ where: { id: disposalId } });
    if (!disposal) return res.status(404).json({ error: 'Not found' });

    const result = await prisma.$transaction([
      prisma.disposal.update({
        where: { id: disposalId },
        data: { status: 'COMPLETED', disposalDate: new Date() }
      }),
      prisma.asset.update({
        where: { id: disposal.assetId },
        data: { status: 'DA_THANH_LY' }
      })
    ]);
    res.json(result[0]);
  } catch (error) {
    res.status(400).json({ error: 'Error completing disposal' });
  }
});

// Reject disposal proposal
router.put('/:id/reject', requireAuth, requireRoles('ADMIN', 'MANAGER_DUOC', 'MANAGER_CNTT', 'MANAGER_TCHC'), async (req: any, res) => {
  try {
    const disposalId = parseInt(req.params.id);
    const disposal = await prisma.disposal.findUnique({
      where: { id: disposalId },
      include: { asset: { select: { managingUnit: true } } },
    });
    if (!disposal) return res.status(404).json({ error: 'Not found' });
    const unitScope = getManagingUnitForRole(req.user?.role);
    if (unitScope && disposal.asset?.managingUnit !== unitScope) {
      return res.status(403).json({ error: 'Bạn chỉ được từ chối đề xuất thanh lý thuộc khối phụ trách.' });
    }

    await prisma.$transaction([
      prisma.disposal.update({
        where: { id: disposalId },
        data: { status: 'REJECTED', note: req.body.reason || 'Từ chối thanh lý, chuyển phương án sửa chữa' }
      }),
      prisma.asset.update({
        where: { id: disposal.assetId },
        data: { status: 'BAO_TRI' }
      })
    ]);
    res.json({ message: 'Đã từ chối đề xuất thanh lý' });
  } catch (error) {
    res.status(400).json({ error: 'Error rejecting disposal' });
  }
});

export default router;
