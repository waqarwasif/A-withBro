import { SQLiteDatabase } from 'expo-sqlite';
import { createExpoSqlExecutor } from '../../data/db';
import {
  enqueueDriveDeletes,
  listDriveFileIdsByPhotoIds,
} from '../../data/repositories/backupRepo';
import {
  deletePhotosPermanently,
  getPhotoById,
  getPhotoCountsByCourse,
  getPhotoCountsForDate,
  listPhotosByCourse,
  listRecentlyDeletedPhotos,
  movePhotosToCourse,
  restorePhotos,
  softDeletePhotos,
  updatePhotoDimensions,
} from '../../data/repositories/photosRepo';
import { Photo } from '../../domain/types';
import { formatLocalDateYYYYMMDD } from '../../domain/utils';
import { deletePhotoFile, rotateSavedPhoto } from '../../platform/files';

export async function fetchCoursePhotos(
  db: SQLiteDatabase,
  courseId: string | null,
  sortOrder: 'desc' | 'asc' = 'desc',
): Promise<Photo[]> {
  return listPhotosByCourse(createExpoSqlExecutor(db), courseId, sortOrder);
}

export async function fetchPhotoById(db: SQLiteDatabase, id: string): Promise<Photo | null> {
  return getPhotoById(createExpoSqlExecutor(db), id);
}

export async function fetchCourseCounts(
  db: SQLiteDatabase,
): Promise<{ byCourse: Record<string, number>; unsorted: number }> {
  return getPhotoCountsByCourse(createExpoSqlExecutor(db));
}

export async function fetchTodaySlotCounts(
  db: SQLiteDatabase,
  today: Date = new Date(),
): Promise<Record<string, number>> {
  return getPhotoCountsForDate(createExpoSqlExecutor(db), formatLocalDateYYYYMMDD(today));
}

export async function moveLibraryPhotos(
  db: SQLiteDatabase,
  photoIds: readonly string[],
  targetCourseId: string | null,
): Promise<void> {
  return movePhotosToCourse(createExpoSqlExecutor(db), photoIds, targetCourseId);
}

export async function softDeleteLibraryPhotos(
  db: SQLiteDatabase,
  photoIds: readonly string[],
): Promise<void> {
  return softDeletePhotos(createExpoSqlExecutor(db), photoIds);
}

export async function restoreLibraryPhotos(
  db: SQLiteDatabase,
  photoIds: readonly string[],
): Promise<void> {
  return restorePhotos(createExpoSqlExecutor(db), photoIds);
}

export async function permanentlyDeleteLibraryPhotos(
  db: SQLiteDatabase,
  photoIds: readonly string[],
): Promise<void> {
  const executor = createExpoSqlExecutor(db);
  const driveIds = await listDriveFileIdsByPhotoIds(executor, photoIds);
  if (driveIds.length > 0) {
    await enqueueDriveDeletes(executor, driveIds);
  }
  const fileNames = await deletePhotosPermanently(executor, photoIds);
  for (const fileName of fileNames) {
    deletePhotoFile(fileName);
  }
}

export async function fetchRecentlyDeleted(db: SQLiteDatabase): Promise<Photo[]> {
  return listRecentlyDeletedPhotos(createExpoSqlExecutor(db));
}

export async function rotatePhotoInLibrary(
  db: SQLiteDatabase,
  photo: Photo,
  degrees: number = 90,
): Promise<Photo> {
  const updated = await rotateSavedPhoto(photo.fileName, degrees);
  await updatePhotoDimensions(
    createExpoSqlExecutor(db),
    photo.id,
    updated.width,
    updated.height,
    updated.bytes,
  );
  return {
    ...photo,
    width: updated.width,
    height: updated.height,
    bytes: updated.bytes,
  };
}
