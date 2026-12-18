import { Photo } from './types';

export const PDF_PART_SIZE = 25;

export type ExportFilter =
  | { type: 'all' }
  | { type: 'single_date'; date: string }
  | { type: 'date_range'; fromDate: string; toDate: string }
  | { type: 'selected'; ids: readonly string[] };

export interface PdfPageInput {
  courseName: string;
  lectureDate: string;
  base64Jpeg: string;
}

export function sortPhotosOldestFirst(photos: readonly Photo[]): Photo[] {
  return [...photos].sort((a, b) => {
    const dateA = a.lectureDate ?? '';
    const dateB = b.lectureDate ?? '';
    if (dateA !== dateB) {
      if (!dateA) return 1;
      if (!dateB) return -1;
      return dateA.localeCompare(dateB);
    }
    const timeA = a.capturedAt ?? a.createdAt;
    const timeB = b.capturedAt ?? b.createdAt;
    if (timeA !== timeB) {
      return timeA - timeB;
    }
    return a.id.localeCompare(b.id);
  });
}

export function filterPhotosForExport(
  photos: readonly Photo[],
  filter: ExportFilter,
): Photo[] {
  let filtered: Photo[];
  switch (filter.type) {
    case 'all':
      filtered = [...photos];
      break;
    case 'single_date':
      filtered = photos.filter((p) => p.lectureDate === filter.date);
      break;
    case 'date_range': {
      const [minDate, maxDate] =
        filter.fromDate <= filter.toDate
          ? [filter.fromDate, filter.toDate]
          : [filter.toDate, filter.fromDate];
      filtered = photos.filter(
        (p) => p.lectureDate !== null && p.lectureDate >= minDate && p.lectureDate <= maxDate,
      );
      break;
    }
    case 'selected': {
      const set = new Set(filter.ids);
      filtered = photos.filter((p) => set.has(p.id));
      break;
    }
  }
  return sortPhotosOldestFirst(filtered);
}

export function splitIntoParts<T>(
  items: readonly T[],
  maxPerPart: number = PDF_PART_SIZE,
): T[][] {
  if (items.length === 0) return [];
  const size = Math.max(1, maxPerPart);
  const parts: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    parts.push(items.slice(i, i + size));
  }
  return parts;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildPdfHtml(pages: readonly PdfPageInput[]): string {
  const pageBlocks = pages
    .map((page, index) => {
      const isLast = index === pages.length - 1;
      return `
        <div class="page${isLast ? ' last' : ''}">
          <div class="header">
            <span class="course">${escapeHtml(page.courseName)}</span>
            <span class="date">${escapeHtml(page.lectureDate)}</span>
          </div>
          <div class="image-wrap">
            <img src="data:image/jpeg;base64,${page.base64Jpeg}" />
          </div>
        </div>
      `;
    })
    .join('\n');

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <style>
          @page { size: A4; margin: 12mm; }
          * { box-sizing: border-box; }
          body { margin: 0; padding: 0; font-family: sans-serif; color: #1B1826; }
          .page {
            width: 100%;
            height: 268mm;
            display: flex;
            flex-direction: column;
            page-break-after: always;
          }
          .page.last { page-break-after: auto; }
          .header {
            display: flex;
            justify-content: space-between;
            align-items: baseline;
            border-bottom: 1px solid #E6E4F0;
            padding-bottom: 6px;
            margin-bottom: 10px;
            font-size: 13px;
          }
          .course { font-weight: 700; }
          .date { color: #625E70; }
          .image-wrap {
            flex: 1;
            display: flex;
            align-items: center;
            justify-content: center;
            overflow: hidden;
          }
          img {
            max-width: 100%;
            max-height: 100%;
            object-fit: contain;
          }
        </style>
      </head>
      <body>
        ${pageBlocks}
      </body>
    </html>
  `;
}
