import { BACKUP_MANIFEST_SCHEMA_VERSION, BackupManifest } from '../../domain/backup';
import { BackupState, Course, Photo, PhotoSource, Slot, Weekday } from '../../domain/types';
import { generateUuid } from '../../domain/utils';
import { SqlExecutor } from '../sqliteTypes';
import { getSetting, setSetting } from './settingsRepo';

const DEVICE_ID_KEY = 'local_device_id';
const PENDING_DRIVE_DELETES_KEY = 'pending_drive_deletes';

interface CourseRow {
  id: string;
  name: string;
  code: string | null;
  teacher: string | null;
  color: string;
  archived: number;
  created_at: number;
  updated_at: number;
}

interface SlotRow {
  id: string;
  course_id: string;
  weekday: number;
  start_min: number;
  end_min: number;
}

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

function mapPhoto(row: PhotoRow): Photo {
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

export async function getOrCreateLocalDeviceId(db: SqlExecutor): Promise<string> {
  const existing = await getSetting(db, DEVICE_ID_KEY);
  if (existing) return existing;
  const created = generateUuid();
  await setSetting(db, DEVICE_ID_KEY, created);
  return created;
}

export async function listPhotosNeedingBackup(db: SqlExecutor): Promise<Photo[]> {
  const rows = await db.getAllAsync<PhotoRow>(
    `SELECT * FROM photos
     WHERE deleted_at IS NULL AND (backup_state != 'uploaded' OR drive_file_id IS NULL)
     ORDER BY created_at ASC`,
  );
  return rows.map(mapPhoto);
}

export async function countPhotosNeedingBackup(db: SqlExecutor): Promise<number> {
  const row = await db.getFirstAsync<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt FROM photos
     WHERE deleted_at IS NULL AND (backup_state != 'uploaded' OR drive_file_id IS NULL)`,
  );
  return Number(row?.cnt ?? 0);
}

export async function markPhotoUploaded(
  db: SqlExecutor,
  photoId: string,
  driveFileId: string,
  nowMs: number = Date.now(),
): Promise<void> {
  await db.runAsync(
    `UPDATE photos
     SET drive_file_id = ?, backup_state = 'uploaded', updated_at = ?
     WHERE id = ?`,
    [driveFileId, nowMs, photoId],
  );
}

export async function markPhotoBackupError(
  db: SqlExecutor,
  photoId: string,
  nowMs: number = Date.now(),
): Promise<void> {
  await db.runAsync(
    `UPDATE photos SET backup_state = 'error', updated_at = ? WHERE id = ?`,
    [nowMs, photoId],
  );
}

export async function buildLocalManifest(
  db: SqlExecutor,
  deviceId: string,
  nowMs: number = Date.now(),
): Promise<BackupManifest> {
  const [courseRows, slotRows, photoRows] = await Promise.all([
    db.getAllAsync<CourseRow>('SELECT * FROM courses'),
    db.getAllAsync<SlotRow>('SELECT * FROM slots'),
    db.getAllAsync<PhotoRow>('SELECT * FROM photos'),
  ]);

  const courses: Course[] = courseRows.map((r) => ({
    id: r.id,
    name: r.name,
    code: r.code,
    teacher: r.teacher,
    color: r.color,
    archived: r.archived === 1,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));

  const slots: Slot[] = slotRows.map((r) => ({
    id: r.id,
    courseId: r.course_id,
    weekday: r.weekday as Weekday,
    startMin: r.start_min,
    endMin: r.end_min,
  }));

  return {
    schemaVersion: BACKUP_MANIFEST_SCHEMA_VERSION,
    deviceId,
    updatedAt: nowMs,
    courses,
    slots,
    photos: photoRows.map(mapPhoto),
  };
}

/**
 * Idempotently restores courses, slots, and photo metadata from a Drive manifest.
 * Safe to re-run after an interruption.
 */
export async function applyRestoredManifest(
  db: SqlExecutor,
  manifest: BackupManifest,
): Promise<void> {
  await db.withTransactionAsync(async () => {
    for (const c of manifest.courses) {
      await db.runAsync(
        `INSERT INTO courses (id, name, code, teacher, color, archived, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO NOTHING`,
        [
          c.id,
          c.name,
          c.code,
          c.teacher,
          c.color,
          c.archived ? 1 : 0,
          c.createdAt,
          c.updatedAt,
        ],
      );
    }

    for (const s of manifest.slots) {
      await db.runAsync(
        `INSERT INTO slots (id, course_id, weekday, start_min, end_min)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO NOTHING`,
        [s.id, s.courseId, s.weekday, s.startMin, s.endMin],
      );
    }

    for (const p of manifest.photos) {
      await db.runAsync(
        `INSERT INTO photos (
           id, course_id, file_name, content_hash, captured_at, lecture_date,
           source, width, height, bytes, deleted_at, drive_file_id, backup_state,
           created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO NOTHING`,
        [
          p.id,
          p.courseId,
          p.fileName,
          p.contentHash,
          p.capturedAt,
          p.lectureDate,
          p.source,
          p.width,
          p.height,
          p.bytes,
          p.deletedAt,
          p.driveFileId,
          p.driveFileId ? 'uploaded' : p.backupState,
          p.createdAt,
          p.updatedAt,
        ],
      );
    }
  });
}

export async function listPendingDriveDeletes(db: SqlExecutor): Promise<string[]> {
  const raw = await getSetting(db, PENDING_DRIVE_DELETES_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export async function enqueueDriveDeletes(
  db: SqlExecutor,
  driveFileIds: readonly string[],
): Promise<void> {
  const valid = driveFileIds.filter((id) => Boolean(id));
  if (valid.length === 0) return;
  const existing = await listPendingDriveDeletes(db);
  const merged = Array.from(new Set([...existing, ...valid]));
  await setSetting(db, PENDING_DRIVE_DELETES_KEY, JSON.stringify(merged));
}

export async function removePendingDriveDelete(
  db: SqlExecutor,
  driveFileId: string,
): Promise<void> {
  const existing = await listPendingDriveDeletes(db);
  const next = existing.filter((id) => id !== driveFileId);
  await setSetting(db, PENDING_DRIVE_DELETES_KEY, JSON.stringify(next));
}

export async function listDriveFileIdsByPhotoIds(
  db: SqlExecutor,
  photoIds: readonly string[],
): Promise<string[]> {
  if (photoIds.length === 0) return [];
  const placeholders = photoIds.map(() => '?').join(',');
  const rows = await db.getAllAsync<{ drive_file_id: string | null }>(
    `SELECT drive_file_id FROM photos
     WHERE id IN (${placeholders}) AND drive_file_id IS NOT NULL`,
    [...photoIds],
  );
  return rows.map((r) => r.drive_file_id).filter((id): id is string => Boolean(id));
}

export async function listExpiredDeletedDriveFileIds(
  db: SqlExecutor,
  nowMs: number = Date.now(),
  maxAgeDays: number = 30,
): Promise<string[]> {
  const cutoff = nowMs - maxAgeDays * 24 * 60 * 60 * 1000;
  const rows = await db.getAllAsync<{ drive_file_id: string | null }>(
    `SELECT drive_file_id FROM photos
     WHERE deleted_at IS NOT NULL AND deleted_at <= ? AND drive_file_id IS NOT NULL`,
    [cutoff],
  );
  return rows.map((r) => r.drive_file_id).filter((id): id is string => Boolean(id));
}
