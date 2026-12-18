import * as ImagePicker from 'expo-image-picker';
import { SQLiteDatabase } from 'expo-sqlite';
import { createExpoSqlExecutor } from '../../data/db';
import {
  findPhotosByHashes,
  insertPhoto,
  movePhotosToCourse,
  restorePhotos,
} from '../../data/repositories/photosRepo';
import { parseExifDateTime } from '../../domain/exifDate';
import { fileFor } from '../../domain/filing';
import { Photo, Slot } from '../../domain/types';
import { formatLocalDateYYYYMMDD, generateUuid } from '../../domain/utils';
import {
  deletePhotoFile,
  hashFileBytes,
  processAndSaveBoardPhoto,
} from '../../platform/files';

export type ImportItemStatus = 'new' | 'duplicate_active' | 'duplicate_deleted';

export interface ImportPreviewItem {
  tempKey: string;
  uri: string;
  fileName: string | null;
  width: number;
  height: number;
  contentHash: string;
  capturedAt: Date | null;
  lectureDate: string | null;
  destinationCourseId: string | null;
  status: ImportItemStatus;
  matchedPhoto: Photo | null;
  restoreDeletedMatch: boolean;
}

export interface ImportCommitResult {
  importedCount: number;
  restoredCount: number;
  skippedCount: number;
}

export async function pickAndPrepareImport(
  db: SQLiteDatabase,
  activeSlots: readonly Slot[],
): Promise<{ canceled: boolean; items: ImportPreviewItem[] }> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    exif: true,
    allowsEditing: false,
  });

  if (result.canceled || result.assets.length === 0) {
    return { canceled: true, items: [] };
  }

  const preparedRaw = await Promise.all(
    result.assets.map(async (asset, idx) => {
      const exif = (asset.exif ?? {}) as Record<string, unknown>;
      const capturedAt =
        parseExifDateTime(exif.DateTimeOriginal) ??
        parseExifDateTime(exif.DateTimeDigitized) ??
        parseExifDateTime(exif.DateTime);

      const contentHash = await hashFileBytes(asset.uri);
      return {
        tempKey: `${idx}-${asset.uri}`,
        uri: asset.uri,
        fileName: asset.fileName ?? null,
        width: asset.width,
        height: asset.height,
        contentHash,
        capturedAt,
        lectureDate: capturedAt ? formatLocalDateYYYYMMDD(capturedAt) : null,
      };
    }),
  );

  const existingMatches = await findPhotosByHashes(
    createExpoSqlExecutor(db),
    preparedRaw.map((p) => p.contentHash),
  );

  const byHash = new Map<string, Photo>();
  for (const photo of existingMatches) {
    const prev = byHash.get(photo.contentHash);
    // Prefer active match if somehow both exist
    if (!prev || prev.deletedAt !== null) {
      byHash.set(photo.contentHash, photo);
    }
  }

  const seenInBatch = new Set<string>();
  const items: ImportPreviewItem[] = preparedRaw.map((raw) => {
    const dbMatch = byHash.get(raw.contentHash) ?? null;
    const isBatchDuplicate = seenInBatch.has(raw.contentHash);
    seenInBatch.add(raw.contentHash);

    if (isBatchDuplicate || (dbMatch && dbMatch.deletedAt === null)) {
      return {
        ...raw,
        destinationCourseId: dbMatch?.courseId ?? null,
        status: 'duplicate_active',
        matchedPhoto: dbMatch,
        restoreDeletedMatch: false,
      };
    }

    if (dbMatch && dbMatch.deletedAt !== null) {
      return {
        ...raw,
        destinationCourseId: dbMatch.courseId,
        status: 'duplicate_deleted',
        matchedPhoto: dbMatch,
        restoreDeletedMatch: true,
      };
    }

    const destinationCourseId = raw.capturedAt ? fileFor(raw.capturedAt, activeSlots) : null;
    return {
      ...raw,
      destinationCourseId,
      status: 'new',
      matchedPhoto: null,
      restoreDeletedMatch: false,
    };
  });

  return { canceled: false, items };
}

export async function commitImportPreview(
  db: SQLiteDatabase,
  items: readonly ImportPreviewItem[],
): Promise<ImportCommitResult> {
  const executor = createExpoSqlExecutor(db);
  let importedCount = 0;
  let restoredCount = 0;
  let skippedCount = 0;

  for (const item of items) {
    if (item.status === 'duplicate_active') {
      skippedCount += 1;
      continue;
    }

    if (item.status === 'duplicate_deleted') {
      if (item.restoreDeletedMatch && item.matchedPhoto) {
        await restorePhotos(executor, [item.matchedPhoto.id]);
        if (item.destinationCourseId !== item.matchedPhoto.courseId) {
          await movePhotosToCourse(executor, [item.matchedPhoto.id], item.destinationCourseId);
        }
        restoredCount += 1;
      } else {
        skippedCount += 1;
      }
      continue;
    }

    const id = generateUuid();
    const saved = await processAndSaveBoardPhoto(
      item.uri,
      id,
      item.width,
      item.height,
    );

    try {
      await insertPhoto(executor, {
        id,
        courseId: item.destinationCourseId,
        fileName: saved.fileName,
        contentHash: item.contentHash,
        capturedAt: item.capturedAt ? item.capturedAt.getTime() : null,
        lectureDate: item.lectureDate,
        source: 'import',
        width: saved.width,
        height: saved.height,
        bytes: saved.bytes,
      });
      importedCount += 1;
    } catch (err) {
      deletePhotoFile(saved.fileName);
      throw err;
    }
  }

  return { importedCount, restoredCount, skippedCount };
}
