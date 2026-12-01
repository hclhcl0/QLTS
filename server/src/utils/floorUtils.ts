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

/** Returns known string variants matching a requested floor filter value. */
export function getFloorFilterVariants(fl: string): string[] {
  const canonical = normalizeFloorLabel(fl) || fl.trim();
  const variants = CANONICAL_FLOOR_ALIAS_MAP[canonical];
  if (variants) return Array.from(new Set([canonical, fl.trim(), ...variants]));
  return [fl.trim()];
}
