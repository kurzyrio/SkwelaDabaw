/**
 * Safely parse ISO-8601 and MySQL datetime strings ("YYYY-MM-DD HH:MM:SS")
 * across Safari/iOS WebKit, Chromium, and Firefox.
 */
export function parseServerDate(value?: string | number | Date | null): Date | null {
  if (value == null || value === '') return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === 'number') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const raw = String(value).trim();
  if (!raw) return null;

  // Normalize "YYYY-MM-DD HH:MM:SS" -> "YYYY-MM-DDTHH:MM:SS" for Safari/WebKit compatibility
  const normalized = /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(raw)
    ? raw.replace(' ', 'T')
    : raw;

  const parsed = new Date(normalized);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed;
  }

  const fallback = new Date(raw);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

export function formatServerDate(
  value?: string | number | Date | null,
  options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' },
  fallback = 'Recent'
): string {
  const parsed = parseServerDate(value);
  if (!parsed) return fallback;
  return parsed.toLocaleDateString('en-US', options);
}

export function formatServerTime(
  value?: string | number | Date | null,
  options: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' },
  fallback = ''
): string {
  const parsed = parseServerDate(value);
  if (!parsed) return fallback;
  return parsed.toLocaleTimeString([], options);
}
