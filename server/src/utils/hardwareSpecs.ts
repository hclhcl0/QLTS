/**
 * Shared helpers for normalizing, parsing, and formatting structured computer hardware specifications.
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

export const HARDWARE_SPEC_LABELS: ReadonlyArray<readonly [keyof ComputerHardwareSpecs, string]> = [
  ['cpu', 'CPU'],
  ['mainboard', 'Main'],
  ['ram', 'RAM'],
  ['storage', 'Ổ cứng'],
  ['gpu', 'GPU'],
  ['monitor', 'Màn hình'],
  ['psu', 'Nguồn'],
  ['os', 'HĐH'],
  ['network', 'IP/MAC']
];

const ALLOWED_KEYS = new Set<keyof ComputerHardwareSpecs>(
  HARDWARE_SPEC_LABELS.map(([key]) => key)
);

/** Parses raw JSON string or partial object into a trimmed ComputerHardwareSpecs map. */
export function parseHardwareSpecs(raw?: string | Record<string, unknown> | null): ComputerHardwareSpecs {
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

/** Serializes structured hardware specs to JSON or returns null when empty. */
export function serializeHardwareSpecs(raw?: string | Record<string, unknown> | null): string | null {
  const parsed = parseHardwareSpecs(raw);
  return Object.keys(parsed).length > 0 ? JSON.stringify(parsed) : null;
}

/** Formats non-empty structured hardware specs into a concise single-line summary. */
export function formatHardwareSpecsSummary(raw?: string | Record<string, unknown> | null): string {
  const parsed = parseHardwareSpecs(raw);
  const parts: string[] = [];
  for (const [key, label] of HARDWARE_SPEC_LABELS) {
    const val = parsed[key];
    if (val) parts.push(`${label}: ${val}`);
  }
  return parts.join(' | ');
}

/** Combines legacy specifications text with structured hardwareSpecs without duplicating identical strings. */
export function combineAssetSpecsText(
  specifications?: string | null,
  hardwareSpecs?: string | null
): string {
  const legacy = (specifications || '').trim();
  const structured = formatHardwareSpecsSummary(hardwareSpecs);
  if (!structured) return legacy;
  if (!legacy) return structured;
  if (legacy === structured || legacy.includes(structured)) return legacy;
  return `${legacy} | ${structured}`;
}
