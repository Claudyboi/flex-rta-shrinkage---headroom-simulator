import type { TimeRange } from '../types/rta';

export const DEFAULT_EXCLUDED_TEAMS = [
  'Dave Mark Binag Sesnorio',
  'Chelsea Ann Raniela Ardeña Viray',
  'Shiela Mae Sabas Madera',
];

export const INTERVAL_HOURS = Array.from({ length: 19 }, (_, idx) => idx + 5); // 5..23

export function formatHourIntervalLabel(hour: number): string {
  const start = `${String(hour).padStart(2, '0')}:00`;
  const end = hour === 23 ? '00:00' : `${String(hour + 1).padStart(2, '0')}:00`;
  return `${start}-${end}`;
}

export function formatMinutes(totalMin: number, isEndBoundary = false): string {
  if (totalMin >= 1440 && isEndBoundary) return '00:00';
  const clamped = Math.max(0, Math.min(1440, Math.round(totalMin)));
  const h = Math.floor(clamped / 60) % 24;
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Generates 30-minute time points from 05:00 (300) to 00:00 (1440).
 */
export function getHalfHourOptions(minMin = 300, maxMin = 1440): Array<{ value: number; label: string }> {
  const opts: Array<{ value: number; label: string }> = [];
  for (let m = minMin; m <= maxMin; m += 30) {
    opts.push({
      value: m,
      label: formatMinutes(m, m === 1440),
    });
  }
  return opts;
}

/**
 * Normalizes an Excel date serial, Date object, or string into YYYY-MM-DD.
 */
export function normalizeExcelDate(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'number' && Number.isFinite(val)) {
    // Excel epoch: 1899-12-30 (accounts for 1900 leap-year bug cleanly for dates >= 1900-03-01)
    const days = Math.floor(val);
    if (days < 1 || days > 2958465) return '';
    const utcMs = Date.UTC(1899, 11, 30) + days * 86400000;
    const d = new Date(utcMs);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const day = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  const raw = String(val).trim();
  if (!raw) return '';

  // ISO YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  // MM/DD/YYYY or M/D/YYYY or M-D-YYYY
  const usMatch = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
  if (usMatch) {
    const [, m, d, yRaw] = usMatch;
    const y = yRaw.length === 2 ? `20${yRaw}` : yRaw;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  // Month name formats like "Dec 16, 2026" or "16-Dec-2026" or "16 Dec"
  const parsed = Date.parse(raw);
  if (!Number.isNaN(parsed)) {
    const d = new Date(parsed);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  return raw;
}

export function formatDisplayDate(isoDate: string): string {
  if (!isoDate) return 'Unknown Date';
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return isoDate;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/**
 * Converts Excel numeric time serial OR "HH:MM" / "HH:MM:SS" / "H:MM AM/PM" to minutes 0..1440.
 * Returns null if blank or unparseable.
 */
export function parseTimePointToMinutes(val: unknown, treatZeroAsMidnightEnd = false): number | null {
  if (val === null || val === undefined) return null;

  if (typeof val === 'number' && Number.isFinite(val)) {
    // Handle pure time serials (0..1) or datetime serials (e.g. 46000.625)
    const frac = val % 1;
    let mins = Math.round(frac * 1440);
    if (val >= 1 && frac === 0) {
      // Edge case where 1.0 represents 24:00
      return treatZeroAsMidnightEnd ? 1440 : 0;
    }
    if (mins === 0 && treatZeroAsMidnightEnd) return 1440;
    if (mins >= 1440) return 1440;
    return mins;
  }

  const str = String(val).trim();
  if (!str || str === '-' || str.toLowerCase() === 'n/a' || str.toLowerCase() === 'none') {
    return null;
  }

  // Handle AM/PM format
  const ampmMatch = str.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)$/i);
  if (ampmMatch) {
    let h = Number(ampmMatch[1]);
    const m = Number(ampmMatch[2]);
    const period = ampmMatch[4].toUpperCase();
    if (period === 'PM' && h < 12) h += 12;
    if (period === 'AM' && h === 12) h = 0;
    const total = h * 60 + m;
    if (total === 0 && treatZeroAsMidnightEnd) return 1440;
    return Math.max(0, Math.min(1440, total));
  }

  // Handle 24h HH:MM or HH:MM:SS
  const match = str.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (match) {
    const h = Number(match[1]);
    const m = Number(match[2]);
    if (h === 24 && m === 0) return 1440;
    if (h > 24 || m >= 60) return null;
    const total = h * 60 + m;
    if (total === 0 && treatZeroAsMidnightEnd) return 1440;
    return total;
  }

  return null;
}

/**
 * Parses a range string like "15:00-00:00" or "13:00:00 - 14:00:00" into { start, end }.
 */
export function parseSingleTimeRange(raw: string): TimeRange | null {
  const cleaned = raw.trim();
  if (!cleaned || cleaned === '-' || cleaned.toLowerCase() === 'off' || cleaned.toLowerCase() === 'rd') {
    return null;
  }
  const parts = cleaned.split(/\s*[-–—to]+\s*/i);
  if (parts.length !== 2) return null;

  const start = parseTimePointToMinutes(parts[0], false);
  const end = parseTimePointToMinutes(parts[1], true);
  if (start === null || end === null) return null;

  // If end <= start (e.g. 22:00-02:00 overnight), clamp to 1440 for the 05:00-00:00 EST day window
  const effectiveEnd = end <= start ? 1440 : Math.min(1440, end);
  if (effectiveEnd <= start) return null;

  return {
    start,
    end: effectiveEnd,
    raw: cleaned,
  };
}

/**
 * Parses comma-separated (or semicolon-separated) ranges like "13:00-14:00, 19:00-20:00".
 */
export function parseTimeRangeList(val: unknown): TimeRange[] {
  if (val === null || val === undefined) return [];
  const str = String(val).trim();
  if (!str) return [];

  const segments = str.split(/[,;\n]+/);
  const ranges: TimeRange[] = [];
  for (const seg of segments) {
    const trimmed = seg.trim();
    if (!trimmed) continue;
    const parsed = parseSingleTimeRange(trimmed);
    if (parsed) {
      ranges.push(parsed);
    }
  }
  return ranges;
}

/**
 * Parses Break1 (15m), Lunch (60m), or Break2 (15m) from either:
 * - a range string ("14:30-14:45")
 * - a start time string ("14:30" or "14:30:00")
 * - an Excel numeric serial (0.604166...)
 */
export function parseBreakOrLunchWindow(val: unknown, defaultDurationMin: number): TimeRange | null {
  if (val === null || val === undefined || val === '') return null;

  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return null;
    if (trimmed.includes('-') || trimmed.includes('–')) {
      return parseSingleTimeRange(trimmed);
    }
    const start = parseTimePointToMinutes(trimmed, false);
    if (start === null) return null;
    return {
      start,
      end: Math.min(1440, start + defaultDurationMin),
      raw: trimmed,
    };
  }

  if (typeof val === 'number') {
    const start = parseTimePointToMinutes(val, false);
    if (start === null) return null;
    return {
      start,
      end: Math.min(1440, start + defaultDurationMin),
      raw: formatMinutes(start),
    };
  }

  return null;
}

export function normalizeNameKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}
