import { formatBytes, isValidYYYYMMDD } from '../utils';

describe('utils', () => {
  test('isValidYYYYMMDD validates calendar dates strictly', () => {
    expect(isValidYYYYMMDD('2026-12-18')).toBe(true);
    expect(isValidYYYYMMDD('2024-02-29')).toBe(true);
    expect(isValidYYYYMMDD('2026-02-29')).toBe(false);
    expect(isValidYYYYMMDD('2026-13-01')).toBe(false);
    expect(isValidYYYYMMDD('18-12-2026')).toBe(false);
  });

  test('formatBytes formats B, KB, MB, and GB cleanly', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2 KB');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB');
    expect(formatBytes(2 * 1024 * 1024 * 1024)).toBe('2.00 GB');
  });
});
