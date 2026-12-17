import { parseExifDateTime } from '../exifDate';

describe('parseExifDateTime', () => {
  test('parses standard EXIF YYYY:MM:DD HH:MM:SS', () => {
    const d = parseExifDateTime('2026:12:16 09:35:12');
    expect(d).not.toBeNull();
    expect(d?.getFullYear()).toBe(2026);
    expect(d?.getMonth()).toBe(11);
    expect(d?.getDate()).toBe(16);
    expect(d?.getHours()).toBe(9);
    expect(d?.getMinutes()).toBe(35);
    expect(d?.getSeconds()).toBe(12);
  });

  test('returns null for missing or invalid EXIF dates', () => {
    expect(parseExifDateTime(null)).toBeNull();
    expect(parseExifDateTime(undefined)).toBeNull();
    expect(parseExifDateTime('')).toBeNull();
    expect(parseExifDateTime('2026:02:31 10:00:00')).toBeNull();
    expect(parseExifDateTime('not-a-date')).toBeNull();
  });
});
