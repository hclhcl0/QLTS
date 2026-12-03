/**
 * Shared client utilities for parsing, formatting, and editing structured computer hardware specs.
 */
export interface ComputerHardwareSpecs {
  cpu?: string;
  mainboard?: string;
  ram?: string;
  storage?: string;
  gpu?: string;
  monitor?: string;
  psu?: string;
  os?: string;
  network?: string;
}

export interface HardwareSpecFieldDef {
  key: keyof ComputerHardwareSpecs;
  label: string;
  shortLabel: string;
  placeholder: string;
}

export const HARDWARE_SPEC_FIELDS: ReadonlyArray<HardwareSpecFieldDef> = [
  { key: 'cpu', label: 'Vi xử lý (CPU)', shortLabel: 'CPU', placeholder: 'VD: Intel Core i5-12400 / Ryzen 5 5600G' },
  { key: 'mainboard', label: 'Bo mạch chủ (Mainboard)', shortLabel: 'Main', placeholder: 'VD: ASUS PRIME H610M-K D4' },
  { key: 'ram', label: 'Bộ nhớ RAM', shortLabel: 'RAM', placeholder: 'VD: 16GB DDR4 3200MHz (2x8GB)' },
  { key: 'storage', label: 'Ổ cứng (SSD / HDD)', shortLabel: 'Ổ cứng', placeholder: 'VD: SSD NVMe 512GB + HDD 1TB' },
  { key: 'gpu', label: 'Card đồ họa (GPU)', shortLabel: 'GPU', placeholder: 'VD: Intel UHD 730 / RTX 3060 12GB' },
  { key: 'monitor', label: 'Màn hình', shortLabel: 'Màn hình', placeholder: 'VD: Dell 24 inch FHD P2422H' },
  { key: 'psu', label: 'Nguồn (PSU) / Vỏ case', shortLabel: 'Nguồn', placeholder: 'VD: Cooler Master 550W' },
  { key: 'os', label: 'Hệ điều hành', shortLabel: 'HĐH', placeholder: 'VD: Windows 11 Pro 64-bit' },
  { key: 'network', label: 'Địa chỉ IP / MAC / Kết nối', shortLabel: 'IP/MAC', placeholder: 'VD: LAN 192.168.1.45 / MAC AA:BB:CC...' }
];

const ALLOWED_KEYS = new Set<keyof ComputerHardwareSpecs>(
  HARDWARE_SPEC_FIELDS.map((f) => f.key)
);

/** Parses JSON string or partial object into a clean ComputerHardwareSpecs map. */
export function parseHardwareSpecs(raw?: string | ComputerHardwareSpecs | null): ComputerHardwareSpecs {
  if (!raw) return {};
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return {};
    try {
      obj = JSON.parse(trimmed);
    } catch {
      return {};
    }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};

  const result: ComputerHardwareSpecs = {};
  for (const [key, val] of Object.entries(obj as Record<string, unknown>)) {
    if (!ALLOWED_KEYS.has(key as keyof ComputerHardwareSpecs)) continue;
    if (typeof val !== 'string') continue;
    const clean = val.trim();
    if (clean) {
      result[key as keyof ComputerHardwareSpecs] = clean;
    }
  }
  return result;
}

/** Returns true when at least one hardware component field is populated. */
export function hasHardwareSpecs(raw?: string | ComputerHardwareSpecs | null): boolean {
  return Object.keys(parseHardwareSpecs(raw)).length > 0;
}

/** Serializes structured hardware specs to JSON string, or null if all fields are blank. */
export function serializeHardwareSpecs(raw?: string | ComputerHardwareSpecs | null): string | null {
  const parsed = parseHardwareSpecs(raw);
  return Object.keys(parsed).length > 0 ? JSON.stringify(parsed) : null;
}

/** Returns ordered label-value pairs for non-empty hardware fields. */
export function getPopulatedHardwareEntries(
  raw?: string | ComputerHardwareSpecs | null
): Array<{ key: keyof ComputerHardwareSpecs; label: string; shortLabel: string; value: string }> {
  const parsed = parseHardwareSpecs(raw);
  const entries: Array<{ key: keyof ComputerHardwareSpecs; label: string; shortLabel: string; value: string }> = [];
  for (const field of HARDWARE_SPEC_FIELDS) {
    const val = parsed[field.key];
    if (val) {
      entries.push({
        key: field.key,
        label: field.label,
        shortLabel: field.shortLabel,
        value: val
      });
    }
  }
  return entries;
}

/** Formats non-empty structured hardware specs into a concise single-line summary. */
export function formatHardwareSpecsSummary(raw?: string | ComputerHardwareSpecs | null): string {
  return getPopulatedHardwareEntries(raw)
    .map((e) => `${e.shortLabel}: ${e.value}`)
    .join(' | ');
}

/** Combines legacy specifications text and structured hardware specs cleanly without duplicates. */
export function combineAssetSpecsText(
  specifications?: string | null,
  hardwareSpecs?: string | ComputerHardwareSpecs | null
): string {
  const legacy = (specifications || '').trim();
  const structured = formatHardwareSpecsSummary(hardwareSpecs);
  if (!structured) return legacy;
  if (!legacy) return structured;
  if (legacy === structured || legacy.includes(structured)) return legacy;
  return `${legacy} | ${structured}`;
}

/** Detects whether an asset belongs to CNTT or resembles a computer/laptop/workstation/server. */
export function isComputerAssetLike(
  managingUnit?: string | null,
  assetName?: string | null,
  categoryName?: string | null
): boolean {
  if (managingUnit === 'CNTT') return true;
  const hay = `${assetName || ''} ${categoryName || ''}`.toLowerCase();
  return /(máy vi tính|máy tính|laptop|workstation|máy trạm|server|máy chủ|all in one|mini pc|\bpc\b|khối cpu)/i.test(hay);
}
