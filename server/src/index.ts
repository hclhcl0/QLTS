import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import authRoutes from './routes/auth';
import departmentRoutes from './routes/departments';
import categoryRoutes from './routes/categories';
import assetRoutes from './routes/assets';
import transferRoutes from './routes/transfers';
import maintenanceRoutes from './routes/maintenance';
import inventoryRoutes from './routes/inventory';
import disposalRoutes from './routes/disposals';
import depreciationRoutes from './routes/depreciation';
import calibrationRoutes from './routes/calibrations';
import plannedMaintenanceRoutes from './routes/plannedMaintenance';
import dashboardRoutes from './routes/dashboard';
import exportRoutes from './routes/export';
import committeeRoutes from './routes/committee';
import userRoutes from './routes/users';
import settingsRoutes from './routes/settings';
import { requireAuth, requireAdmin } from './middleware/auth';
import { getTelegramConfig, maskBotToken, sendTelegramMessage } from './services/telegram';
import { syncTbytRecords, fixPostgresSequences } from './syncTbytData';
import { syncCnttRecords } from './syncCnttData';
import { inferFloorFromLocationDetail, normalizeFloorLabel } from './utils/floorUtils';

const app = express();
const PORT = process.env.PORT || 3001;

// 1. Ensure Persistent Storage & SQLite Database Initialization
const dbUrl = process.env.DATABASE_URL || 'file:./dev.db';
if (dbUrl.startsWith('file:')) {
  const dbFilePath = dbUrl.replace('file:', '').trim();
  const dbDir = path.dirname(dbFilePath);
  
  if (dbDir && dbDir !== '.' && !fs.existsSync(dbDir)) {
    try {
      fs.mkdirSync(dbDir, { recursive: true });
      console.log(`[Storage] Created persistent database directory: ${dbDir}`);
    } catch (e) {
      console.warn(`[Storage] Warning creating directory ${dbDir}:`, e);
    }
  }

  // If persistent database file does not exist yet (first deploy), copy initial bundled database
  if (!fs.existsSync(dbFilePath)) {
    const bundledCandidates = [
      path.join(__dirname, '../prisma/dev.db'),
      path.join(__dirname, '../../prisma/dev.db'),
      path.join(process.cwd(), 'prisma/dev.db'),
      path.join(process.cwd(), 'server/prisma/dev.db')
    ];
    const foundBundled = bundledCandidates.find(p => fs.existsSync(p));
    if (foundBundled) {
      try {
        fs.copyFileSync(foundBundled, dbFilePath);
        console.log(`[Storage] Initialized persistent database from ${foundBundled} -> ${dbFilePath}`);
      } catch (e) {
        console.warn('[Storage] Could not copy initial database:', e);
      }
    }
  }
}

// 2. Ensure Uploads Directory
const uploadsDir = process.env.UPLOADS_DIR || path.join(__dirname, '../uploads');
if (!fs.existsSync(uploadsDir)) {
  try { fs.mkdirSync(uploadsDir, { recursive: true }); } catch {}
}

app.use(cors({ origin: process.env.CORS_ORIGIN || '*' }));
app.use(express.json());
app.use('/uploads', express.static(uploadsDir));

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/departments', departmentRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/assets', assetRoutes);
app.use('/api/transfers', transferRoutes);
app.use('/api/maintenance', maintenanceRoutes);
app.use('/api/planned-maintenance', plannedMaintenanceRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/disposals', disposalRoutes);
app.use('/api/depreciation', depreciationRoutes);
app.use('/api/calibrations', calibrationRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/export', exportRoutes);
app.use('/api/committee', committeeRoutes);
app.use('/api/users', userRoutes);
app.use('/api/settings', settingsRoutes);

// Health check & Database connection diagnostic endpoint for Coolify / Docker
app.get('/api/health', async (req, res) => {
  try {
    const userCount = await prisma.user.count();
    const assetCount = await prisma.asset.count();
    res.json({
      status: 'ok',
      database: 'connected',
      userCount,
      assetCount,
      time: new Date().toISOString()
    });
  } catch (err: any) {
    res.status(500).json({
      status: 'database_error',
      database: 'disconnected',
      error: err?.message || String(err),
      time: new Date().toISOString()
    });
  }
});

// Admin: DB status & diagnostic — GET /api/admin/db-status
app.get('/api/admin/db-status', requireAuth, requireAdmin, async (req, res) => {
  try {
    const isPg = (process.env.DATABASE_URL || '').toLowerCase().includes('postgres');
    const assetCount = await prisma.asset.count().catch(() => -1);
    const maintCount = await prisma.maintenanceRequest.count().catch(() => -1);
    const calibCount = await prisma.calibrationRecord.count().catch(() => -1);

    // Check PlannedMaintenance table existence
    let pmCount = -1;
    let pmError = null;
    try {
      pmCount = await prisma.plannedMaintenance.count();
    } catch (e: any) {
      pmError = e.message;
    }

    // Count "Bảo trì bảo dưỡng" contamination
    const contaminated = await prisma.maintenanceRequest.count({
      where: { issueDescription: { contains: 'Bảo trì bảo dưỡng' } }
    }).catch(() => -1);

    const duocMaint = await prisma.maintenanceRequest.count({
      where: { managingUnit: 'DUOC' }
    }).catch(() => -1);

    const { config: tgCfg, source: tgSource } = await getTelegramConfig();
    const telegramConfigured = Boolean(
      tgCfg.enabled &&
        tgCfg.botToken &&
        (tgCfg.defaultChatId || tgCfg.chatIdDuoc || tgCfg.chatIdCntt || tgCfg.chatIdTchc)
    );

    res.json({
      ok: true,
      dbType: isPg ? 'PostgreSQL' : 'SQLite',
      databaseUrl: (process.env.DATABASE_URL || 'NOT_SET').replace(/:\/\/.*@/, '://***@'),
      telegramConfigured,
      telegramSource: tgSource,
      counts: { assets: assetCount, maintenance: maintCount, calibrations: calibCount, plannedMaintenance: pmCount, contaminatedMaint: contaminated, duocMaint },
      plannedMaintenanceError: pmError,
      time: new Date().toISOString()
    });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Admin: Test Telegram configuration — GET or POST /api/admin/test-telegram
app.all('/api/admin/test-telegram', requireAuth, requireAdmin, async (req, res) => {
  const { config: tgCfg, source: tgSource } = await getTelegramConfig();
  const token = tgCfg.botToken;
  const chatId = tgCfg.defaultChatId || tgCfg.chatIdDuoc || tgCfg.chatIdCntt || tgCfg.chatIdTchc;
  const maskedToken = maskBotToken(token);

  if (!token || !chatId) {
    return res.status(400).json({
      ok: false,
      status: 'MISSING_ENV_VARS',
      message: 'Chưa cấu hình đầy đủ Telegram Bot Token và Chat ID (vào mục Hệ thống → Cài đặt & Telegram hoặc thiết lập biến môi trường).',
      envStatus: {
        TELEGRAM_BOT_TOKEN: token ? `Đã cấu hình (${maskedToken})` : 'CHƯA CẤU HÌNH (trống)',
        TELEGRAM_CHAT_ID: chatId ? `Đã cấu hình (${chatId})` : 'CHƯA CẤU HÌNH (trống)'
      },
      guide: [
        '1. Đăng nhập Admin -> mở mục Hệ thống -> Cài đặt & Telegram trong phần mềm',
        '2. Dán TELEGRAM_BOT_TOKEN (từ @BotFather) -> bấm Tự dò Group ID để chọn nhóm',
        '3. Bấm Lưu cấu hình và Gửi tin nhắn thử nghiệm'
      ]
    });
  }

  const nowStr = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
  const testText = [
    `🔔 <b>QLTS CDC ĐÀ NẴNG - TEST KẾT NỐI</b>`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `✅ Kết nối Bot Telegram thành công! (${tgSource === 'db' ? 'Cài đặt giao diện' : 'Biến môi trường'})`,
    `🕐 Thời gian: ${nowStr}`,
    `📌 Từ nay các yêu cầu báo hỏng thiết bị y tế / CNTT / TCHC sẽ tự động gửi thông báo về nhóm này.`
  ].join('\n');

  const result = await sendTelegramMessage(testText, {
    tokenOverride: token,
    chatIdOverride: chatId,
    ignoreDisabled: true,
  });

  if (!result.ok) {
    return res.status(400).json({
      ok: false,
      status: 'TELEGRAM_REJECTED',
      message: `Telegram API từ chối gửi tin: ${result.error}`,
      config: { botToken: maskedToken, chatId, source: tgSource },
      telegramError: result.telegramResponse
    });
  }

  res.json({
    ok: true,
    status: 'SUCCESS',
    message: 'Đã gửi tin nhắn thử nghiệm thành công tới nhóm Telegram!',
    config: { botToken: maskedToken, chatId, source: tgSource },
    telegramResponse: result.telegramResponse
  });
});

// Admin: Force TBYT sync — POST /api/admin/sync-tbyt
app.post('/api/admin/sync-tbyt', requireAuth, requireAdmin, async (req, res) => {
  const logs: string[] = [];
  const log = (msg: string) => { console.log(msg); logs.push(msg); };

  try {
    log('[ForceSync] Starting manual TBYT sync...');
    const isPg = (process.env.DATABASE_URL || '').toLowerCase().includes('postgres');
    log(`[ForceSync] DB type: ${isPg ? 'PostgreSQL' : 'SQLite'}`);

    // Step 0: Fix PostgreSQL sequence desynchronization
    if (isPg) {
      log('[ForceSync] Resetting PostgreSQL sequences to avoid ID unique constraint errors...');
      await fixPostgresSequences(prisma);
      log('[ForceSync] Sequences reset completed.');
    }

    // Step 1: Direct cleanup of contaminated records (no dependency on assetMap)
    const deleted1 = await prisma.maintenanceRequest.deleteMany({
      where: { issueDescription: { contains: 'Bảo trì bảo dưỡng' } }
    }).catch((e: any) => { log(`[ForceSync] cleanup error: ${e.message}`); return { count: -1 }; });
    log(`[ForceSync] Deleted ${deleted1.count} contaminated "Bảo trì bảo dưỡng" records`);

    // Step 2: Run full syncTbytRecords
    await syncTbytRecords(prisma);
    log('[ForceSync] syncTbytRecords completed successfully');

    // Step 3: Final counts
    const pmCount = await prisma.plannedMaintenance.count().catch(() => -1);
    const duocCount = await prisma.maintenanceRequest.count({ where: { managingUnit: 'DUOC' } }).catch(() => -1);
    const contamCount = await prisma.maintenanceRequest.count({
      where: { issueDescription: { contains: 'Bảo trì bảo dưỡng' } }
    }).catch(() => -1);

    log(`[ForceSync] Final: PlannedMaintenance=${pmCount}, DUOC_repair=${duocCount}, contaminated=${contamCount}`);

    res.json({ ok: true, logs, result: { plannedMaintenance: pmCount, duocRepair: duocCount, contaminated: contamCount } });
  } catch (err: any) {
    log(`[ForceSync] ERROR: ${err.message}`);
    res.status(500).json({ ok: false, error: err.message, logs });
  }
});

// Admin: Force CNTT sync — GET & POST /api/admin/sync-cntt
app.all('/api/admin/sync-cntt', requireAuth, requireAdmin, async (req, res) => {
  const logs: string[] = [];
  const log = (msg: string) => { console.log(msg); logs.push(msg); };

  try {
    log('[ForceSync-CNTT] Starting manual CNTT asset synchronization...');
    const result = await syncCnttRecords(prisma, true, log);
    res.json({ ok: true, logs, result });
  } catch (err: any) {
    log(`[ForceSync-CNTT] ERROR: ${err.message}`);
    res.status(500).json({ ok: false, error: err.message, logs });
  }
});

// Serve frontend static assets in production if client/dist exists
const possibleDistPaths = [
  path.join(__dirname, '../../client/dist'),
  path.join(__dirname, '../client/dist'),
  path.join(process.cwd(), '../client/dist'),
  path.join(process.cwd(), 'client/dist'),
  '/app/client/dist'
];
const staticPath = possibleDistPaths.find(p => fs.existsSync(p)) || null;

if (staticPath) {
  console.log(`Serving static client files from: ${staticPath}`);
  app.use(express.static(staticPath));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) {
      return next();
    }
    res.sendFile(path.join(staticPath, 'index.html'));
  });
}

import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function autoMigrateAndSeed() {
  try {
    const isPg = (process.env.DATABASE_URL || '').toLowerCase().includes('postgres');
    const seedDataCandidates = [
      path.join(__dirname, '../prisma/initial-seed-data.json'),
      path.join(__dirname, '../../prisma/initial-seed-data.json'),
      path.join(process.cwd(), 'prisma/initial-seed-data.json'),
      path.join(process.cwd(), 'server/prisma/initial-seed-data.json')
    ];
    const foundSeed = seedDataCandidates.find(p => fs.existsSync(p));
    let seedData: any = null;
    if (foundSeed) {
      try {
        seedData = JSON.parse(fs.readFileSync(foundSeed, 'utf-8'));
      } catch (parseErr) {
        console.warn('[Database] Could not parse initial-seed-data.json:', parseErr);
      }
    }

    const assetIdMap = new Map<number, number>();
    const deptIdMap = new Map<number, number>();
    const catIdMap = new Map<number, number>();

    // 0. Auto-seed if database is empty or incomplete
    const assetCount = await prisma.asset.count().catch(() => 0);
    if (assetCount < 8500 && seedData) {
      console.log(`[Database] Syncing canonical master dataset (${assetCount} -> ${seedData.assets?.length || 0} assets across all 16 departments)...`);
      try {
        if (isPg) {
          await fixPostgresSequences(prisma).catch(() => {});
        }

        // Seed categories safely by code (preserve existing DB IDs if already created)
        const existingCats = await prisma.assetCategory.findMany({ select: { id: true, code: true } });
        const catByCode = new Map(existingCats.map((c) => [c.code, c.id]));
        const catIdUsed = new Set(existingCats.map((c) => c.id));
        for (const cat of seedData.categories || []) {
          const existingCatId = catByCode.get(cat.code);
          if (existingCatId) {
            await prisma.assetCategory.update({
              where: { id: existingCatId },
              data: { name: cat.name, description: cat.description },
            });
            catIdMap.set(cat.id, existingCatId);
          } else {
            const created = await prisma.assetCategory.create({
              data: {
                ...(catIdUsed.has(cat.id) ? {} : { id: cat.id }),
                code: cat.code,
                name: cat.name,
                description: cat.description,
              },
            });
            catByCode.set(created.code, created.id);
            catIdUsed.add(created.id);
            catIdMap.set(cat.id, created.id);
          }
        }

        // Seed departments safely by code
        const existingDepts = await prisma.department.findMany({ select: { id: true, code: true } });
        const deptByCode = new Map(existingDepts.map((d) => [d.code, d.id]));
        const deptIdUsed = new Set(existingDepts.map((d) => d.id));
        for (const dept of seedData.departments || []) {
          const existingDeptId = deptByCode.get(dept.code);
          if (existingDeptId) {
            await prisma.department.update({
              where: { id: existingDeptId },
              data: { name: dept.name, location: dept.location, description: dept.description },
            });
            deptIdMap.set(dept.id, existingDeptId);
          } else {
            const created = await prisma.department.create({
              data: {
                ...(deptIdUsed.has(dept.id) ? {} : { id: dept.id }),
                code: dept.code,
                name: dept.name,
                location: dept.location,
                description: dept.description,
              },
            });
            deptByCode.set(created.code, created.id);
            deptIdUsed.add(created.id);
            deptIdMap.set(dept.id, created.id);
          }
        }

        // Seed users safely by username
        for (const user of seedData.users || []) {
          const mappedDeptId = user.departmentId ? (deptIdMap.get(user.departmentId) ?? user.departmentId) : null;
          await prisma.user.upsert({
            where: { username: user.username },
            update: { fullName: user.fullName, role: user.role, departmentId: mappedDeptId, password: user.password },
            create: { username: user.username, password: user.password, fullName: user.fullName, role: user.role, departmentId: mappedDeptId },
          });
        }

        // Seed committee
        if (Array.isArray(seedData.committee) && seedData.committee.length > 0) {
          for (const mem of seedData.committee) {
            const mappedDeptId = mem.departmentId ? (deptIdMap.get(mem.departmentId) ?? mem.departmentId) : null;
            await prisma.inventoryCommitteeMember.upsert({
              where: { id: mem.id },
              update: {
                fullName: mem.fullName,
                position: mem.position,
                role: mem.role,
                departmentId: mappedDeptId,
                scope: mem.scope,
                isActive: mem.isActive,
                displayOrder: mem.displayOrder,
              },
              create: {
                id: mem.id,
                fullName: mem.fullName,
                position: mem.position,
                role: mem.role,
                departmentId: mappedDeptId,
                scope: mem.scope,
                isActive: mem.isActive,
                displayOrder: mem.displayOrder,
              },
            }).catch(() => {});
          }
        }

        // Deduplicate assets by assetCode and reconcile safely against existing DB IDs/assetCodes/qrCodes
        const dedupedAssetsMap = new Map<string, any>();
        for (const a of seedData.assets || []) {
          if (a?.assetCode && !dedupedAssetsMap.has(a.assetCode)) {
            dedupedAssetsMap.set(a.assetCode, a);
          }
        }
        const dedupedAssets = Array.from(dedupedAssetsMap.values());

        const existingAssets = await prisma.asset.findMany({
          select: { id: true, assetCode: true, qrCode: true },
        });
        const codeToDbId = new Map<string, number>();
        const dbIdSet = new Set<number>();
        const qrOwnerMap = new Map<string, number>();
        for (const ex of existingAssets) {
          codeToDbId.set(ex.assetCode, ex.id);
          dbIdSet.add(ex.id);
          if (ex.qrCode) qrOwnerMap.set(ex.qrCode, ex.id);
        }

        if (isPg) {
          await fixPostgresSequences(prisma).catch(() => {});
        }

        const toUpdate: Array<{ id: number; data: any }> = [];
        const toCreate: any[] = [];

        for (const asset of dedupedAssets) {
          const mappedCatId = catIdMap.get(asset.categoryId) ?? asset.categoryId;
          const mappedDeptId = deptIdMap.get(asset.departmentId) ?? asset.departmentId;
          const cleanFloor = normalizeFloorLabel(asset.floor) ?? inferFloorFromLocationDetail(asset.locationDetail);
          const existingDbId = codeToDbId.get(asset.assetCode);

          const qrOwner = asset.qrCode ? qrOwnerMap.get(asset.qrCode) : undefined;
          const safeQrCode =
            asset.qrCode && (qrOwner === undefined || (existingDbId !== undefined && qrOwner === existingDbId))
              ? asset.qrCode
              : null;

          if (safeQrCode) {
            qrOwnerMap.set(safeQrCode, existingDbId ?? asset.id ?? -1);
          }

          const baseFields = {
            assetCode: asset.assetCode,
            oldAssetCode: asset.oldAssetCode || null,
            name: asset.name,
            categoryId: mappedCatId,
            departmentId: mappedDeptId,
            location: asset.location,
            locationDetail: asset.locationDetail,
            assignedTo: asset.assignedTo,
            yearInUse: asset.yearInUse,
            originalPrice: asset.originalPrice,
            currentValue: asset.currentValue,
            depreciationRate: asset.depreciationRate,
            manufacturer: asset.manufacturer,
            countryOfOrigin: asset.countryOfOrigin,
            specifications: asset.specifications,
            status: asset.status,
            managingUnit: asset.managingUnit,
            floor: cleanFloor,
            buildingAsset: asset.buildingAsset,
            bookQuantity: asset.bookQuantity,
            actualQuantity: asset.actualQuantity,
            quantityDifference: asset.quantityDifference,
            source: asset.source,
            fundingSource: asset.fundingSource,
            decisionNumber: asset.decisionNumber,
            note: asset.note,
            ...(asset.assetGroup !== undefined ? { assetGroup: asset.assetGroup } : {}),
            ...(safeQrCode ? { qrCode: safeQrCode } : {}),
          };

          if (existingDbId) {
            toUpdate.push({ id: existingDbId, data: baseFields });
          } else {
            const canUseSeedId = typeof asset.id === 'number' && !dbIdSet.has(asset.id);
            if (canUseSeedId) dbIdSet.add(asset.id);
            toCreate.push({
              ...(canUseSeedId ? { id: asset.id } : {}),
              ...baseFields,
            });
          }
        }

        // Update existing matched rows in small pool-safe batches
        for (let i = 0; i < toUpdate.length; i += 10) {
          const batch = toUpdate.slice(i, i + 10);
          await Promise.all(
            batch.map((item) =>
              prisma.asset.update({ where: { id: item.id }, data: item.data }).catch(() => {})
            )
          );
        }

        // Bulk-insert missing assets rapidly via createMany (avoids connection pool timeouts)
        for (let i = 0; i < toCreate.length; i += 500) {
          const batch = toCreate.slice(i, i + 500);
          try {
            await prisma.asset.createMany({ data: batch, skipDuplicates: true });
          } catch (batchErr) {
            console.warn(`[Database] Bulk chunk ${i} fallback to single inserts:`, batchErr);
            for (const row of batch) {
              await prisma.asset.create({ data: row }).catch(async () => {
                const { id: _ignoredId, qrCode: _ignoredQr, ...fallbackRow } = row;
                await prisma.asset.create({ data: fallbackRow }).catch(() => {});
              });
            }
          }
        }

        // Rebuild accurate seedAssetId -> live DB assetId map by assetCode
        const refreshed = await prisma.asset.findMany({ select: { id: true, assetCode: true } });
        const refreshedCodeMap = new Map(refreshed.map((a) => [a.assetCode, a.id]));
        for (const asset of dedupedAssets) {
          const dbId = refreshedCodeMap.get(asset.assetCode);
          if (dbId) assetIdMap.set(asset.id, dbId);
        }

        if (isPg) {
          await fixPostgresSequences(prisma).catch(() => {});
        }
        console.log(`[Database] Auto-seed complete: updated=${toUpdate.length}, createdBatch=${toCreate.length}, totalAssets=${refreshed.length}`);
      } catch (seedErr) {
        console.error('[Database] Error auto-seeding data:', seedErr);
      }
    }

    // Ensure all DB floor values use canonical names and backfill null floors when locationDetail states a floor
    try {
      const distinctFloors = await prisma.asset.groupBy({ by: ['floor'] });
      for (const row of distinctFloors) {
        if (row.floor === null) continue;
        const normalized = normalizeFloorLabel(row.floor);
        if (normalized !== row.floor) {
          await prisma.asset.updateMany({
            where: { floor: row.floor },
            data: { floor: normalized },
          });
        }
      }
      const nullFloorRooms = await prisma.asset.findMany({
        where: { floor: null, locationDetail: { not: null } },
        distinct: ['locationDetail'],
        select: { locationDetail: true },
      });
      for (const rm of nullFloorRooms) {
        const inferred = inferFloorFromLocationDetail(rm.locationDetail);
        if (inferred && rm.locationDetail) {
          await prisma.asset.updateMany({
            where: { floor: null, locationDetail: rm.locationDetail },
            data: { floor: inferred },
          });
        }
      }
    } catch {}

    const validAssetIds = new Set(
      (await prisma.asset.findMany({ select: { id: true } })).map((a) => a.id)
    );

    // Ensure Calibrations are seeded (Hiệu chuẩn / Kiểm định TBYT)
    const calibCount = await prisma.calibrationRecord.count().catch(() => 0);
    if (calibCount === 0 && seedData?.calibrations?.length > 0) {
      try {
        console.log(`[Database] Auto-seeding ${seedData.calibrations.length} calibration records for TBYT...`);
        let seededCals = 0;
        for (const cal of seedData.calibrations) {
          const targetAssetId = assetIdMap.get(cal.assetId) ?? cal.assetId;
          if (!validAssetIds.has(targetAssetId)) continue;
          const calFields = {
            assetId: targetAssetId,
            calibrationDate: new Date(cal.calibrationDate),
            nextCalibrationDate: cal.nextCalibrationDate ? new Date(cal.nextCalibrationDate) : null,
            performedBy: cal.performedBy,
            vendor: cal.vendor,
            result: cal.result,
            certificateNumber: cal.certificateNumber,
            note: cal.note,
            serviceType: cal.serviceType,
            servicePackage: cal.servicePackage,
            cost: cal.cost,
            decisionNumber: cal.decisionNumber,
            acceptanceMembers: cal.acceptanceMembers,
            fundingSource: cal.fundingSource,
            deviceStatusAfter: cal.deviceStatusAfter,
            departmentLocation: cal.departmentLocation,
          };
          await prisma.calibrationRecord.upsert({
            where: { id: cal.id },
            update: calFields,
            create: { id: cal.id, ...calFields },
          });
          seededCals++;
        }
        console.log(`[Database] Successfully seeded ${seededCals} calibration records!`);
      } catch (err) {
        console.error('[Database] Error seeding calibration records:', err);
      }
    }

    // Ensure Maintenance/Repair records are seeded (Sửa chữa / Bảo trì TBYT & CNTT)
    const maintCount = await prisma.maintenanceRequest.count().catch(() => 0);
    if (maintCount === 0 && seedData?.maintenance?.length > 0) {
      try {
        console.log(`[Database] Auto-seeding ${seedData.maintenance.length} maintenance/repair records...`);
        let seededMaint = 0;
        for (const m of seedData.maintenance) {
          const targetAssetId = assetIdMap.get(m.assetId) ?? m.assetId;
          const targetDeptId = deptIdMap.get(m.departmentId) ?? m.departmentId;
          if (!validAssetIds.has(targetAssetId)) continue;
          const mFields = {
            assetId: targetAssetId,
            requestedBy: m.requestedBy,
            contactPhone: m.contactPhone,
            departmentId: targetDeptId,
            managingUnit: m.managingUnit,
            locationDetail: m.locationDetail,
            issueDescription: m.issueDescription,
            priority: m.priority,
            status: m.status,
            repairCost: m.repairCost,
            repairVendor: m.repairVendor,
            repairNote: m.repairNote,
            technicianName: m.technicianName,
            maintenanceType: m.maintenanceType,
            servicePackage: m.servicePackage,
            replacementParts: m.replacementParts,
            acceptanceMembers: m.acceptanceMembers,
            fundingSource: m.fundingSource,
            decisionNumber: m.decisionNumber,
            deviceStatusAfter: m.deviceStatusAfter,
            proposalDate: m.proposalDate ? new Date(m.proposalDate) : null,
            approvalDate: m.approvalDate ? new Date(m.approvalDate) : null,
            requestDate: m.requestDate ? new Date(m.requestDate) : new Date(),
            completedDate: m.completedDate ? new Date(m.completedDate) : null,
          };
          await prisma.maintenanceRequest.upsert({
            where: { id: m.id },
            update: mFields,
            create: { id: m.id, ...mFields },
          });
          seededMaint++;
        }
        console.log(`[Database] Successfully seeded ${seededMaint} maintenance records!`);
      } catch (err) {
        console.error('[Database] Error seeding maintenance records:', err);
      }
    }

    // Ensure Campaigns are seeded
    const campCount = await prisma.disposalCampaign.count().catch(() => 0);
    if (campCount === 0 && seedData?.campaigns?.length > 0) {
      try {
        for (const c of seedData.campaigns) {
          await prisma.disposalCampaign.upsert({
            where: { id: c.id },
            update: {
              title: c.title,
              campaignCode: c.campaignCode,
              startDate: new Date(c.startDate),
              endDate: c.endDate ? new Date(c.endDate) : null,
              status: c.status,
              description: c.description,
              issuedBy: c.issuedBy,
            },
            create: {
              id: c.id,
              title: c.title,
              campaignCode: c.campaignCode,
              startDate: new Date(c.startDate),
              endDate: c.endDate ? new Date(c.endDate) : null,
              status: c.status,
              description: c.description,
              issuedBy: c.issuedBy,
            },
          });
        }
      } catch (err) {
        console.error('[Database] Error seeding disposal campaigns:', err);
      }
    }

    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "DisposalCampaign" (
        "id" SERIAL PRIMARY KEY,
        "title" TEXT NOT NULL,
        "campaignCode" TEXT,
        "startDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "endDate" TIMESTAMP(3),
        "status" TEXT NOT NULL DEFAULT 'OPEN',
        "description" TEXT,
        "issuedBy" TEXT,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `).catch(() => {});

    // 1. Dynamic safe column patch for existing databases (prevents missing column errors)
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "SystemSetting" (
        "key" TEXT PRIMARY KEY,
        "value" TEXT NOT NULL,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `).catch(() => {});

    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "PlannedMaintenance" (
        "id" SERIAL PRIMARY KEY,
        "assetId" INTEGER NOT NULL REFERENCES "Asset"("id") ON DELETE CASCADE,
        "maintenanceDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "nextMaintenanceDate" TIMESTAMP(3),
        "cycleMonths" INTEGER DEFAULT 6,
        "performedBy" TEXT,
        "vendor" TEXT,
        "planContent" TEXT,
        "result" TEXT NOT NULL DEFAULT 'PASS',
        "cost" DOUBLE PRECISION DEFAULT 0,
        "decisionNumber" TEXT,
        "acceptanceMembers" TEXT,
        "fundingSource" TEXT,
        "deviceStatusAfter" TEXT DEFAULT 'Hoạt động tốt',
        "note" TEXT,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `).catch(() => {});

    const tablesToPatch = [
      { table: 'Asset', column: 'oldAssetCode', type: 'TEXT' },
      { table: 'Asset', column: 'hardwareSpecs', type: 'TEXT' },
      { table: 'Asset', column: 'assetGroup', type: 'TEXT' },
      { table: 'Asset', column: 'fundingSource', type: 'TEXT' },
      { table: 'Asset', column: 'decisionNumber', type: 'TEXT' },
      { table: 'Asset', column: 'receiptVoucherCode', type: 'TEXT' },
      { table: 'Asset', column: 'receiptDate', type: 'TIMESTAMP(3)' },
      { table: 'Asset', column: 'supplierName', type: 'TEXT' },
      { table: 'Asset', column: 'delivererName', type: 'TEXT' },
      { table: 'Asset', column: 'delivererUnit', type: 'TEXT' },
      { table: 'Asset', column: 'receiptBasis', type: 'TEXT' },
      { table: 'Asset', column: 'receiptWarehouse', type: 'TEXT' },
      { table: 'Asset', column: 'receiptWarehouseLocation', type: 'TEXT' },
      { table: 'Asset', column: 'receiptDocQty', type: 'INTEGER' },
      { table: 'Asset', column: 'receiptAttachedDocs', type: 'TEXT' },
      { table: 'Asset', column: 'receiptAttachments', type: 'TEXT' },
      { table: 'Asset', column: 'issueVoucherCode', type: 'TEXT' },
      { table: 'Asset', column: 'issueDate', type: 'TIMESTAMP(3)' },
      { table: 'Asset', column: 'warehouseKeeper', type: 'TEXT' },
      { table: 'Asset', column: 'receiverName', type: 'TEXT' },
      { table: 'Asset', column: 'receiverUnit', type: 'TEXT' },
      { table: 'Asset', column: 'issueReason', type: 'TEXT' },
      { table: 'Asset', column: 'issueWarehouse', type: 'TEXT' },
      { table: 'Asset', column: 'issueWarehouseLocation', type: 'TEXT' },
      { table: 'Asset', column: 'issueDocQty', type: 'INTEGER' },
      { table: 'Asset', column: 'issueAttachedDocs', type: 'TEXT' },
      { table: 'Asset', column: 'issueAttachments', type: 'TEXT' },
      { table: 'Asset', column: 'unitOfMeasure', type: `TEXT DEFAULT 'Cái'` },
      { table: 'Asset', column: 'voucherCreatorName', type: 'TEXT' },
      { table: 'Asset', column: 'chiefAccountantName', type: 'TEXT' },
      { table: 'Asset', column: 'directorName', type: 'TEXT' },
      { table: 'Asset', column: 'isNewAsset', type: 'BOOLEAN NOT NULL DEFAULT false' },
      { table: 'Asset', column: 'warehouseStatus', type: `TEXT DEFAULT 'CHO_KY_GIAY'` },
      { table: 'Asset', column: 'receiptConfirmedAt', type: 'TIMESTAMP(3)' },
      { table: 'Asset', column: 'receiptConfirmedBy', type: 'TEXT' },
      { table: 'Asset', column: 'issueConfirmedAt', type: 'TIMESTAMP(3)' },
      { table: 'Asset', column: 'issueConfirmedBy', type: 'TEXT' },
      { table: 'Asset', column: 'requiresPeriodicMaintenance', type: 'BOOLEAN NOT NULL DEFAULT false' },
      { table: 'Asset', column: 'maintenanceCycleMonths', type: 'INTEGER' },
      { table: 'Asset', column: 'requiresCalibration', type: 'BOOLEAN NOT NULL DEFAULT false' },
      { table: 'Asset', column: 'calibrationCycleMonths', type: 'INTEGER' },
      { table: 'MaintenanceRequest', column: 'repairSource', type: `TEXT DEFAULT 'NGOAI_HOP_DONG'` },
      { table: 'MaintenanceRequest', column: 'contractNumber', type: 'TEXT' },
      { table: 'MaintenanceRequest', column: 'repairCategory', type: `TEXT DEFAULT 'SUA_CHUA_PHAN_CUNG'` },
      { table: 'MaintenanceRequest', column: 'fundingSource', type: 'TEXT' },
      { table: 'MaintenanceRequest', column: 'decisionNumber', type: 'TEXT' },
      { table: 'MaintenanceRequest', column: 'servicePackage', type: 'TEXT' },
      { table: 'MaintenanceRequest', column: 'replacementParts', type: 'TEXT' },
      { table: 'MaintenanceRequest', column: 'acceptanceMembers', type: 'TEXT' },
      { table: 'Disposal', column: 'decisionNumber', type: 'TEXT' },
      { table: 'Disposal', column: 'fundingSource', type: 'TEXT' },
      { table: 'Disposal', column: 'campaignName', type: 'TEXT' },
      { table: 'Disposal', column: 'technicalAssessment', type: 'TEXT' },
      { table: 'Disposal', column: 'technicalInspector', type: 'TEXT' },
      { table: 'Disposal', column: 'inspectionDate', type: 'TIMESTAMP(3)' },
      { table: 'Disposal', column: 'disposalMethod', type: 'TEXT' },
      { table: 'InventorySession', column: 'decisionNumber', type: 'TEXT' },
      { table: 'InventorySession', column: 'fundingSource', type: 'TEXT' }
    ];

    for (const item of tablesToPatch) {
      try {
        await prisma.$executeRawUnsafe(`ALTER TABLE "${item.table}" ADD COLUMN IF NOT EXISTS "${item.column}" ${item.type};`);
      } catch {}
    }

    // 2. Ensure 20 default users exist and passwords are valid
    const defaultUsers = [
      { username: 'admin', role: 'ADMIN', fullName: 'Admin', pass: 'admin123' },
      { username: 'manager_duoc', role: 'MANAGER_DUOC', fullName: 'Quản Lý Tài Sản - Khoa Dược (TBYT)', pass: '123456' },
      { username: 'manager_cntt', role: 'MANAGER_CNTT', fullName: 'Quản Lý Tài Sản - Tổ CNTT', pass: '123456' },
      { username: 'manager_tchc', role: 'MANAGER_TCHC', fullName: 'Quản Lý Tài Sản - Phòng TCHC', pass: '123456' },
      { username: 'pkdk', role: 'DEPARTMENT', fullName: 'Phòng Khám Đa Khoa', deptCode: 'PKDK', pass: '123456' },
      { username: 'xn', role: 'DEPARTMENT', fullName: 'Khoa Xét Nghiệm - CĐHA - TDCN', deptCode: 'XN', pass: '123456' },
      { username: 'bnn', role: 'DEPARTMENT', fullName: 'Khoa Bệnh Nghề Nghiệp', deptCode: 'BNN', pass: '123456' },
      { username: 'dd', role: 'DEPARTMENT', fullName: 'Khoa Dinh Dưỡng', deptCode: 'DD', pass: '123456' },
      { username: 'skmt', role: 'DEPARTMENT', fullName: 'Khoa Sức Khỏe Môi Trường - YTTH', deptCode: 'SKMT', pass: '123456' },
      { username: 'skss', role: 'DEPARTMENT', fullName: 'Khoa Sức Khỏe Sinh Sản', deptCode: 'SKSS', pass: '123456' },
      { username: 'khnv', role: 'DEPARTMENT', fullName: 'Phòng Kế Hoạch Nghiệp Vụ', deptCode: 'KHNV', pass: '123456' },
      { username: 'ttgdsk', role: 'DEPARTMENT', fullName: 'Khoa Truyền Thông Giáo Dục Sức Khỏe', deptCode: 'TTGDSK', pass: '123456' },
      { username: 'kstct', role: 'DEPARTMENT', fullName: 'Khoa Ký Sinh Trùng - Côn Trùng', deptCode: 'KSTCT', pass: '123456' },
      { username: 'pcbkln', role: 'DEPARTMENT', fullName: 'Khoa Phòng Chống Bệnh Không Lây Nhiễm', deptCode: 'PCBKLN', pass: '123456' },
      { username: 'dvtyt', role: 'DEPARTMENT', fullName: 'Khoa Dược - Vật Tư Y Tế', deptCode: 'DVTYT', pass: '123456' },
      { username: 'hiv', role: 'DEPARTMENT', fullName: 'Khoa HIV/AIDS và QLĐTNC', deptCode: 'HIV', pass: '123456' },
      { username: 'pcbtn', role: 'DEPARTMENT', fullName: 'Khoa Phòng Chống Bệnh Truyền Nhiễm', deptCode: 'PCBTN', pass: '123456' },
      { username: 'tckt', role: 'DEPARTMENT', fullName: 'Phòng Tài Chính - Kế Toán', deptCode: 'TCKT', pass: '123456' },
      { username: 'tchc', role: 'DEPARTMENT', fullName: 'Phòng Tổ Chức - Hành Chính', deptCode: 'TCHC', pass: '123456' },
      { username: 'kdytqt', role: 'DEPARTMENT', fullName: 'Khoa Kiểm Dịch Y Tế Quốc Tế', deptCode: 'KDYTQT', pass: '123456' },
    ];

    for (const u of defaultUsers) {
      const existing = await prisma.user.findFirst({ where: { username: u.username } });
      let deptId: number | null = null;
      if (u.deptCode) {
        const dept = await prisma.department.findUnique({ where: { code: u.deptCode } });
        if (dept) deptId = dept.id;
      }
      if (!existing) {
        const hash = await bcrypt.hash(u.pass, 10);
        await prisma.user.create({
          data: {
            username: u.username,
            password: hash,
            fullName: u.fullName,
            role: u.role,
            departmentId: deptId
          }
        });
      } else {
        const needsRoleFix = existing.role !== u.role || (deptId && existing.departmentId !== deptId);
        const needsAdminNameFix =
          existing.username === 'admin' &&
          typeof existing.fullName === 'string' &&
          existing.fullName.includes('Quản Trị Viên Tối Cao');
        if (needsRoleFix || needsAdminNameFix) {
          await prisma.user.update({
            where: { id: existing.id },
            data: {
              role: u.role,
              departmentId: deptId || existing.departmentId,
              ...(needsAdminNameFix ? { fullName: u.fullName } : {}),
            },
          });
        }
      }
    }
    // 3. Resilient CNTT Asset synchronization (exact codes per department from Excel)
    try {
      await syncCnttRecords(prisma);
    } catch (cnttErr: any) {
      console.error('[Database] Error in syncCnttRecords:', cnttErr);
    }

    // 4. Resilient cross-database synchronization for TBYT Planned Maintenance and Repairs
    try {
      await syncTbytRecords(prisma);
    } catch (syncErr: any) {
      console.error('[Database] Error in syncTbytRecords:', syncErr);
    }

    console.log('[Database] Auto-migration and user synchronization verified.');
  } catch (err) {
    console.warn('[Database] Auto-migration notice:', err);
  }
}

app.listen(PORT, async () => {
  console.log(`QLTS Server is running on port ${PORT}`);
  await autoMigrateAndSeed();
});
