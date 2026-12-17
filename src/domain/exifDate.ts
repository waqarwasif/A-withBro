/**
 * Parses standard EXIF date-time strings ("YYYY:MM:DD HH:MM:SS" or ISO-like)
 * into a local Date. Returns null when missing or invalid.
 */
export function parseExifDateTime(raw: unknown): Date | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  const exifMatch = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(trimmed);
  if (exifMatch) {
    const year = Number(exifMatch[1]);
    const month = Number(exifMatch[2]);
    const day = Number(exifMatch[3]);
    const hour = Number(exifMatch[4]);
    const minute = Number(exifMatch[5]);
    const second = Number(exifMatch[6]);

    if (
      month < 1 ||
      month > 12 ||
      day < 1 ||
      day > 31 ||
      hour > 23 ||
      minute > 59 ||
      second > 59
    ) {
      return null;
    }

    const date = new Date(year, month - 1, day, hour, minute, second, 0);
    if (
      date.getFullYear() !== year ||
      date.getMonth() !== month - 1 ||
      date.getDate() !== day
    ) {
      return null;
    }
    return date;
  }

  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}
