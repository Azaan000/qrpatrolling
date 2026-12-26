/**
 * Parse a backend ISO timestamp (naive UTC from Flask or Z-suffixed UTC) into a local Date.
 */
export function parseUtcDate(iso?: string | null): Date | null {
  if (!iso) return null
  const normalized =
    iso.endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(iso) ? iso : `${iso}Z`
  const d = new Date(normalized)
  return Number.isNaN(d.getTime()) ? null : d
}

export function formatLocalDateTime(iso?: string | null, fallback = 'N/A'): string {
  const d = parseUtcDate(iso)
  return d ? d.toLocaleString() : fallback
}

export function formatLocalTime(iso?: string | null, fallback = 'N/A'): string {
  const d = parseUtcDate(iso)
  return d ? d.toLocaleTimeString() : fallback
}

export function formatLocalDate(iso?: string | null, fallback = 'N/A'): string {
  const d = parseUtcDate(iso)
  return d ? d.toLocaleDateString() : fallback
}
