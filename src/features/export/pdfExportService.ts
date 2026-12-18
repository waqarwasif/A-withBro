import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import {
  buildPdfHtml,
  ExportFilter,
  filterPhotosForExport,
  PDF_PART_SIZE,
  PdfPageInput,
  splitIntoParts,
} from '../../domain/pdfExport';
import { Photo } from '../../domain/types';
import { readPhotoAsDownscaledBase64 } from '../../platform/files';

export interface PdfExportProgress {
  current: number;
  total: number;
  partIndex: number;
  totalParts: number;
}

export class ExportCancelledError extends Error {
  constructor() {
    super('Export cancelled.');
    this.name = 'ExportCancelledError';
  }
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'Apluswithbro';
}

export async function exportPhotosToPdfAndShare(
  photos: readonly Photo[],
  courseName: string,
  filter: ExportFilter,
  options: {
    onProgress?: (progress: PdfExportProgress) => void;
    signal?: AbortSignal;
    partSize?: number;
  } = {},
): Promise<{ pdfUris: string[]; exportedCount: number }> {
  const ordered = filterPhotosForExport(photos, filter);
  if (ordered.length === 0) {
    throw new Error('No photos match the selected export filter.');
  }

  const parts = splitIntoParts(ordered, options.partSize ?? PDF_PART_SIZE);
  const total = ordered.length;
  const totalParts = parts.length;
  const pdfUris: string[] = [];
  let processed = 0;

  for (let pIdx = 0; pIdx < parts.length; pIdx++) {
    const partPhotos = parts[pIdx];
    const pages: PdfPageInput[] = [];

    for (const photo of partPhotos) {
      if (options.signal?.aborted) {
        throw new ExportCancelledError();
      }
      processed += 1;
      options.onProgress?.({
        current: processed,
        total,
        partIndex: pIdx + 1,
        totalParts,
      });

      const base64Jpeg = await readPhotoAsDownscaledBase64(photo.fileName);
      pages.push({
        courseName,
        lectureDate: photo.lectureDate ?? 'Unknown date',
        base64Jpeg,
      });
    }

    if (options.signal?.aborted) {
      throw new ExportCancelledError();
    }

    const html = buildPdfHtml(pages);
    const { uri } = await Print.printToFileAsync({ html });

    const safeCourse = sanitizeFileName(courseName);
    const suffix = totalParts > 1 ? `_part${pIdx + 1}of${totalParts}` : '';
    const namedFile = new File(Paths.cache, `${safeCourse}${suffix}.pdf`);
    const generatedFile = new File(uri);
    if (namedFile.exists) {
      namedFile.delete();
    }
    generatedFile.move(namedFile);
    pdfUris.push(namedFile.uri);
  }

  if (options.signal?.aborted) {
    throw new ExportCancelledError();
  }

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    for (const pdfUri of pdfUris) {
      await Sharing.shareAsync(pdfUri, {
        mimeType: 'application/pdf',
        UTI: 'com.adobe.pdf',
      });
    }
  }

  return { pdfUris, exportedCount: total };
}
