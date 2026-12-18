import { BackupState, Photo, PhotoSource } from '../../domain/types';
import { SqlExecutor } from '../sqliteTypes';

export const RECENTLY_DELETED_DAYS = 30;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

interface PhotoRow {
  id: string;
  course_id: string | null;
  file_name: string;
  content_hash: string;
  captured_at: number | null;
  lecture_date: string | null;
  source: PhotoSource;
  width: number | null;
  height: number | null;
  bytes: number | null;
  deleted_at: number | null;
  drive_file_id: string | null;
  backup_state: BackupState;
  created_at: number;
  updated_at: number;
}

export interface InsertPhotoInput {
  id: string;
  courseId: string | null;
  fileName: string;
  contentHash: string;
  capturedAt: number | null;
  lectureDate: string | null;
  source: PhotoSource;
  width: number | null;
  height: number | null;
  bytes: number | null;
}

function mapPhotoRow(row: PhotoRow): Photo {
  return {
    id: row.id,
    courseId: row.course_id,
    fileName: row.file_name,
    contentHash: row.content_hash,
    capturedAt: row.captured_at,
    lectureDate: row.lecture_date,
    source: row.source,
    width: row.width,
    height: row.height,
    bytes: row.bytes,
    deletedAt: row.deleted_at,
    driveFileId: row.drive_file_id,
    backupState: row.backup_state,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function insertPhoto(
  db: SqlExecutor,
  input: InsertPhotoInput,
  nowMs: number = Date.now(),
): Promise<Photo> {
  await db.runAsync(
    `INSERT INTO photos (
       id, course_id, file_name, content_hash, captured_at, lecture_date,
       source, width, height, bytes, deleted_at, drive_file_id, backup_state,
       created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, 'pending', ?, ?)`,
    [
      input.id,
      input.courseId,
      input.fileName,
      input.contentHash,
      input.capturedAt,
      input.lectureDate,
      input.source,
      input.width,
      input.height,
      input.bytes,
      nowMs,
      nowMs,
    ],
  );

  return {
    ...input,
    deletedAt: null,
    driveFileId: null,
    backupState: 'pending',
    createdAt: nowMs,
    updatedAt: nowMs,
  };
}

export async function getPhotoById(db: SqlExecutor, id: string): Promise<Photo | null> {
  const row = await db.getFirstAsync<PhotoRow>('SELECT * FROM photos WHERE id = ?', [id]);
  return row ? mapPhotoRow(row) : null;
}

export async function findPhotosByHashes(
  db: SqlExecutor,
  hashes: readonly string[],
): Promise<Photo[]> {
  if (hashes.length === 0) return [];
  const uniqueHashes = Array.from(new Set(hashes));
  const placeholders = uniqueHashes.map(() => '?').join(',');
  const rows = await db.getAllAsync<PhotoRow>(
    `SELECT * FROM photos WHERE content_hash IN (${placeholders})`,
    uniqueHashes,
  );
  return rows.map(mapPhotoRow);
}

export async function listPhotosByCourse(
  db: SqlExecutor,
  courseId: string | null,
  sortOrder: 'desc' | 'asc' = 'desc',
): Promise<Photo[]> {
  const dir = sortOrder === 'asc' ? 'ASC' : 'DESC';
  const where =
    courseId === null
      ? 'WHERE course_id IS NULL AND deleted_at IS NULL'
      : 'WHERE course_id = ? AND deleted_at IS NULL';
  const params = courseId === null ? [] : [courseId];

  const rows = await db.getAllAsync<PhotoRow>(
    `SELECT * FROM photos
     ${where}
     ORDER BY COALESCE(lecture_date, '') ${dir}, COALESCE(captured_at, created_at) ${dir}`,
    params,
  );
  return rows.map(mapPhotoRow);
}

export async function listRecentlyDeletedPhotos(db: SqlExecutor): Promise<Photo[]> {
  const rows = await db.getAllAsync<PhotoRow>(
    'SELECT * FROM photos WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC',
  );
  return rows.map(mapPhotoRow);
}

export async function listActivePhotoFileNames(db: SqlExecutor): Promise<string[]> {
  const rows = await db.getAllAsync<{ file_name: string }>(
    'SELECT file_name FROM photos',
  );
  return rows.map((r) => r.file_name);
}

export async function getPhotoCountsByCourse(
  db: SqlExecutor,
): Promise<{ byCourse: Record<string, number>; unsorted: number }> {
  const rows = await db.getAllAsync<{ course_id: string | null; cnt: number }>(
    `SELECT course_id, COUNT(*) AS cnt
     FROM photos
     WHERE deleted_at IS NULL
     GROUP BY course_id`,
  );

  const byCourse: Record<string, number> = {};
  let unsorted = 0;
  for (const row of rows) {
    if (row.course_id === null) {
      unsorted = Number(row.cnt);
    } else {
      byCourse[row.course_id] = Number(row.cnt);
    }
  }
  return { byCourse, unsorted };
}

export async function getPhotoCountsForDate(
  db: SqlExecutor,
  lectureDate: string,
): Promise<Record<string, number>> {
  const rows = await db.getAllAsync<{ course_id: string; cnt: number }>(
    `SELECT course_id, COUNT(*) AS cnt
     FROM photos
     WHERE deleted_at IS NULL AND course_id IS NOT NULL AND lecture_date = ?
     GROUP BY course_id`,
    [lectureDate],
  );

  const counts: Record<string, number> = {};
  for (const row of rows) {
    counts[row.course_id] = Number(row.cnt);
  }
  return counts;
}

export async function movePhotosToCourse(
  db: SqlExecutor,
  photoIds: readonly string[],
  targetCourseId: string | null,
  nowMs: number = Date.now(),
): Promise<void> {
  if (photoIds.length === 0) return;
  const placeholders = photoIds.map(() => '?').join(',');
  await db.runAsync(
    `UPDATE photos SET course_id = ?, updated_at = ? WHERE id IN (${placeholders})`,
    [targetCourseId, nowMs, ...photoIds],
  );
}

export async function updatePhotoDimensions(
  db: SqlExecutor,
  id: string,
  width: number,
  height: number,
  bytes: number | null,
  nowMs: number = Date.now(),
): Promise<void> {
  await db.runAsync(
    `UPDATE photos SET width = ?, height = ?, bytes = ?, updated_at = ? WHERE id = ?`,
    [width, height, bytes, nowMs, id],
  );
}

export async function updatePhotoLectureDate(
  db: SqlExecutor,
  id: string,
  lectureDate: string,
  nowMs: number = Date.now(),
): Promise<void> {
  await db.runAsync(
    `UPDATE photos SET lecture_date = ?, updated_at = ? WHERE id = ?`,
    [lectureDate, nowMs, id],
  );
}

export async function softDeletePhotos(
  db: SqlExecutor,
  photoIds: readonly string[],
  nowMs: number = Date.now(),
): Promise<void> {
  if (photoIds.length === 0) return;
  const placeholders = photoIds.map(() => '?').join(',');
  await db.runAsync(
    `UPDATE photos SET deleted_at = ?, updated_at = ? WHERE id IN (${placeholders})`,
    [nowMs, nowMs, ...photoIds],
  );
}

export async function restorePhotos(
  db: SqlExecutor,
  photoIds: readonly string[],
  nowMs: number = Date.now(),
): Promise<void> {
  if (photoIds.length === 0) return;
  const placeholders = photoIds.map(() => '?').join(',');
  await db.runAsync(
    `UPDATE photos SET deleted_at = NULL, updated_at = ? WHERE id IN (${placeholders})`,
    [nowMs, ...photoIds],
  );
}

/**
 * Permanently deletes photo rows and returns their file_name values so the
 * caller can remove the corresponding files from disk.
 */
export async function deletePhotosPermanently(
  db: SqlExecutor,
  photoIds: readonly string[],
): Promise<string[]> {
  if (photoIds.length === 0) return [];
  const placeholders = photoIds.map(() => '?').join(',');
  const rows = await db.getAllAsync<{ file_name: string }>(
    `SELECT file_name FROM photos WHERE id IN (${placeholders})`,
    [...photoIds],
  );
  await db.runAsync(`DELETE FROM photos WHERE id IN (${placeholders})`, [...photoIds]);
  return rows.map((r) => r.file_name);
}

/**
 * Purges photos that have been in Recently deleted for more than 30 days.
 * Returns the deleted file_names so the caller can remove them from disk.
 */
export async function purgeExpiredDeletedPhotos(
  db: SqlExecutor,
  nowMs: number = Date.now(),
  maxAgeDays: number = RECENTLY_DELETED_DAYS,
): Promise<string[]> {
  const cutoff = nowMs - maxAgeDays * MS_PER_DAY;
  const rows = await db.getAllAsync<{ id: string; file_name: string }>(
    'SELECT id, file_name FROM photos WHERE deleted_at IS NOT NULL AND deleted_at <= ?',
    [cutoff],
  );
  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  const placeholders = ids.map(() => '?').join(',');
  await db.runAsync(`DELETE FROM photos WHERE id IN (${placeholders})`, ids);
  return rows.map((r) => r.file_name);
}
