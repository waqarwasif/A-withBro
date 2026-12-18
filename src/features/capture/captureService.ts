import { SQLiteDatabase } from 'expo-sqlite';
import { createExpoSqlExecutor } from '../../data/db';
import {
  enqueueDriveDeletes,
  listExpiredDeletedDriveFileIds,
} from '../../data/repositories/backupRepo';
import {
  insertPhoto,
  listActivePhotoFileNames,
  purgeExpiredDeletedPhotos,
} from '../../data/repositories/photosRepo';
import { Photo } from '../../domain/types';
import { formatLocalDateYYYYMMDD, generateUuid } from '../../domain/utils';
import {
  cleanupTempCacheFiles,
  deletePhotoFile,
  findMissingPhotoFiles,
  processAndSaveBoardPhoto,
} from '../../platform/files';
import { runBackupSync } from '../backup/backupService';
import { defaultBackupGateway } from '../backup/defaultGateway';

export interface StartupMaintenanceReport {
  purgedCount: number;
  missingFiles: string[];
}

export async function saveCapturedPhoto(
  db: SQLiteDatabase,
  tempUri: string,
  courseId: string | null,
  capturedAt: Date = new Date(),
  sourceWidth?: number,
  sourceHeight?: number,
): Promise<Photo> {
  const id = generateUuid();
  const saved = await processAndSaveBoardPhoto(tempUri, id, sourceWidth, sourceHeight);

  try {
    return await insertPhoto(createExpoSqlExecutor(db), {
      id,
      courseId,
      fileName: saved.fileName,
      contentHash: saved.contentHash,
      capturedAt: capturedAt.getTime(),
      lectureDate: formatLocalDateYYYYMMDD(capturedAt),
      source: 'camera',
      width: saved.width,
      height: saved.height,
      bytes: saved.bytes,
    });
  } catch (err) {
    deletePhotoFile(saved.fileName);
    throw err;
  }
}

export async function runStartupMaintenance(
  db: SQLiteDatabase,
): Promise<StartupMaintenanceReport> {
  cleanupTempCacheFiles();

  const executor = createExpoSqlExecutor(db);
  const expiredDriveIds = await listExpiredDeletedDriveFileIds(executor);
  if (expiredDriveIds.length > 0) {
    await enqueueDriveDeletes(executor, expiredDriveIds);
  }

  const purgedFiles = await purgeExpiredDeletedPhotos(executor);
  for (const fileName of purgedFiles) {
    deletePhotoFile(fileName);
  }

  const allFileNames = await listActivePhotoFileNames(executor);
  const missingFiles = findMissingPhotoFiles(allFileNames);
  if (missingFiles.length > 0) {
    console.warn(`Detected ${missingFiles.length} photo row(s) with missing files.`);
  }

  // Trigger backup sync when the app opens (if enabled)
  runBackupSync(executor, defaultBackupGateway).catch((err) =>
    console.warn('Startup backup sync warning:', err),
  );

  return {
    purgedCount: purgedFiles.length,
    missingFiles,
  };
}
