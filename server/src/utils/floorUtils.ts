export const CANONICAL_FLOOR_ALIAS_MAP: Record<string, string[]> = {
  'Tầng Hầm': ['Tầng Hầm', 'tang ham', 'Hầm', 'ham', 'TB DIEN 2022 TANG HAM'],
  'Tầng 1': ['Tầng 1', 'tang 1', 'T1'],
  'Tầng 2': ['Tầng 2', 'tang 2', 'T2'],
  'Tầng 3': ['Tầng 3', 'tang 3', 'T3'],
  'Tầng 4': ['Tầng 4', 'tang 4', 'T4'],
  'Tầng 5': ['Tầng 5', 'tang 5', 'T5'],
  'Tầng 6': ['Tầng 6', 'tang 6', 'T6'],
  'Tầng 7': ['Tầng 7', 'tang 7', 'T7'],
  'Tầng Mái': ['Tầng Mái', 'tang mai', 'Mái', 'mai'],
  'Khối phụ trợ (KLCTN)': ['Khối phụ trợ (KLCTN)', 'KLCTN', 'KL ONG CAN NHAP'],
};

/** Normalizes legacy/shorthand floor labels into canonical UI floor names. */
export function normalizeFloorLabel(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();
  if (lower === 'none' || lower === 'chưa gắn tầng' || lower === 'dùng chung') {
    return null;
  }
  if (/^(tầng\s*hầm|tang\s*ham|hầm|ham|tb\s*dien\s*2022\s*tang\s*ham)$/i.test(trimmed)) {
    return 'Tầng Hầm';
  }
  if (/^(tầng\s*mái|tang\s*mai|mái|mai)$/i.test(trimmed)) {
    return 'Tầng Mái';
  }
  if (/^(khối\s*phụ\s*trợ.*|klctn|kl\s*ong\s*can\s*nhap)$/i.test(trimmed)) {
    return 'Khối phụ trợ (KLCTN)';
  }
  const numMatch = trimmed.match(/^(?:tầng|tang|t)\s*([1-7])$/i);
  if (numMatch) {
    return `Tầng ${numMatch[1]}`;
  }
  return trimmed;
}

/** Infers canonical floor from a room/locationDetail label when explicit floor is missing. */
export function inferFloorFromLocationDetail(locationDetail?: string | null): string | null {
  if (!locationDetail) return null;
  const trimmed = locationDetail.trim();
  if (!trimmed) return null;

  if (/\bklctn\b/i.test(trimmed)) {
    return 'Khối phụ trợ (KLCTN)';
  }
  const namedMatch =
    trimmed.match(/(?:^|[\s(])(?:tầng|tang)\s*([1-7]|hầm|ham|mái|mai)(?:[\s)]|$)/i) ||
    trimmed.match(/(?:^|[\s(])t([1-7])(?:[\s)]|$)/i);
  if (!namedMatch) return null;

  const token = namedMatch[1].toLowerCase();
  if (token === 'hầm' || token === 'ham') return 'Tầng Hầm';
  if (token === 'mái' || token === 'mai') return 'Tầng Mái';
  return `Tầng ${token}`;
}

/** Returns known string variants matching a requested floor filter value. */
export function getFloorFilterVariants(fl: string): string[] {
  const canonical = normalizeFloorLabel(fl) || fl.trim();
  const variants = CANONICAL_FLOOR_ALIAS_MAP[canonical];
  if (variants) return Array.from(new Set([canonical, fl.trim(), ...variants]));
  return [fl.trim()];
}

/** Builds a Prisma WHERE condition for floor filtering, including NONE/unassigned and variants. */
export function buildFloorPrismaCondition(floor: unknown): Record<string, any> | null {
  if (!floor || typeof floor !== 'string') return null;
  const fl = floor.trim();
  if (!fl || fl === 'Tất cả tầng') return null;
  if (fl === 'NONE' || fl === 'Chưa gắn tầng' || fl === 'Dùng chung') {
    return { OR: [{ floor: null }, { floor: '' }] };
  }
  const variants = getFloorFilterVariants(fl);
  return {
    OR: variants.map((v) => ({ floor: { equals: v, mode: 'insensitive' as const } })),
  };
}

/** Builds a Prisma WHERE condition for room (locationDetail) filtering. */
export function buildRoomPrismaCondition(locationDetail: unknown): Record<string, any> | null {
  if (!locationDetail || typeof locationDetail !== 'string') return null;
  const rm = locationDetail.trim();
  if (!rm || rm === 'Tất cả phòng') return null;
  if (rm === 'NONE' || rm === 'Chưa gắn phòng') {
    return { OR: [{ locationDetail: null }, { locationDetail: '' }] };
  }
  return { locationDetail: { equals: rm, mode: 'insensitive' as const } };
}
