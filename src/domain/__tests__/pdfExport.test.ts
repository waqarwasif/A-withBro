import {
  buildPdfHtml,
  filterPhotosForExport,
  sortPhotosOldestFirst,
  splitIntoParts,
} from '../pdfExport';
import { Photo } from '../types';

function makePhoto(id: string, lectureDate: string | null, capturedAt: number): Photo {
  return {
    id,
    courseId: 'c1',
    fileName: `${id}.jpg`,
    contentHash: `hash-${id}`,
    capturedAt,
    lectureDate,
    source: 'camera',
    width: 1000,
    height: 1400,
    bytes: 50000,
    deletedAt: null,
    driveFileId: null,
    backupState: 'pending',
    createdAt: capturedAt,
    updatedAt: capturedAt,
  };
}

describe('pdfExport helpers', () => {
  const photos: Photo[] = [
    makePhoto('p3', '2026-12-16', 3000),
    makePhoto('p1', '2026-12-10', 1000),
    makePhoto('p2', '2026-12-10', 2000),
    makePhoto('p-unknown', null, 500),
  ];

  test('sortPhotosOldestFirst orders by lectureDate ascending, then capturedAt, with unknown dates last', () => {
    const sorted = sortPhotosOldestFirst(photos);
    expect(sorted.map((p) => p.id)).toEqual(['p1', 'p2', 'p3', 'p-unknown']);
  });

  test('filterPhotosForExport filters single_date, date_range, and selected ids oldest-first', () => {
    expect(
      filterPhotosForExport(photos, { type: 'single_date', date: '2026-12-10' }).map((p) => p.id),
    ).toEqual(['p1', 'p2']);

    expect(
      filterPhotosForExport(photos, {
        type: 'date_range',
        fromDate: '2026-12-10',
        toDate: '2026-12-16',
      }).map((p) => p.id),
    ).toEqual(['p1', 'p2', 'p3']);

    expect(
      filterPhotosForExport(photos, { type: 'selected', ids: ['p3', 'p1'] }).map((p) => p.id),
    ).toEqual(['p1', 'p3']);
  });

  test('splitIntoParts splits 100 photos into 4 parts of 25', () => {
    const many = Array.from({ length: 100 }, (_, i) => i);
    const parts = splitIntoParts(many, 25);
    expect(parts).toHaveLength(4);
    expect(parts[0]).toHaveLength(25);
    expect(parts[3]).toHaveLength(25);
  });

  test('buildPdfHtml renders one A4 page per photo with escaped course name and date', () => {
    const html = buildPdfHtml([
      { courseName: 'C++ & Logic', lectureDate: '2026-12-10', base64Jpeg: 'AAA' },
      { courseName: 'C++ & Logic', lectureDate: '2026-12-16', base64Jpeg: 'BBB' },
    ]);
    expect(html).toContain('C++ &amp; Logic');
    expect(html).toContain('2026-12-10');
    expect(html).toContain('2026-12-16');
    expect(html).toContain('class="page"');
    expect(html).toContain('class="page last"');
  });
});
