import { findOverlappingSlot } from '../../domain/filing';
import { Course } from '../../domain/types';
import { generateUuid } from '../../domain/utils';
import { SqlExecutor } from '../sqliteTypes';
import { listSlots, listSlotsForCourse, SlotWithCourse } from './slotsRepo';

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

export interface CreateCourseInput {
  name: string;
  code?: string | null;
  teacher?: string | null;
  color: string;
}

export interface UpdateCourseInput {
  name?: string;
  code?: string | null;
  teacher?: string | null;
  color?: string;
  archived?: boolean;
}

export type DeleteCoursePhotoMode = 'move_to_unsorted' | 'delete_photos';

function mapCourseRow(row: CourseRow): Course {
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    teacher: row.teacher,
    color: row.color,
    archived: row.archived === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listCourses(
  db: SqlExecutor,
  options: { includeArchived?: boolean } = {},
): Promise<Course[]> {
  const where = options.includeArchived ? '' : 'WHERE archived = 0';
  const rows = await db.getAllAsync<CourseRow>(
    `SELECT * FROM courses ${where} ORDER BY archived ASC, name COLLATE NOCASE ASC`,
  );
  return rows.map(mapCourseRow);
}

export async function getCourseById(db: SqlExecutor, id: string): Promise<Course | null> {
  const row = await db.getFirstAsync<CourseRow>('SELECT * FROM courses WHERE id = ?', [id]);
  return row ? mapCourseRow(row) : null;
}

export async function createCourse(
  db: SqlExecutor,
  input: CreateCourseInput,
  nowMs: number = Date.now(),
): Promise<Course> {
  const trimmedName = input.name.trim();
  if (!trimmedName) {
    throw new Error('Course name is required.');
  }

  const id = generateUuid();
  const code = input.code?.trim() || null;
  const teacher = input.teacher?.trim() || null;

  await db.runAsync(
    `INSERT INTO courses (id, name, code, teacher, color, archived, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
    [id, trimmedName, code, teacher, input.color, nowMs, nowMs],
  );

  return {
    id,
    name: trimmedName,
    code,
    teacher,
    color: input.color,
    archived: false,
    createdAt: nowMs,
    updatedAt: nowMs,
  };
}

export async function updateCourse(
  db: SqlExecutor,
  id: string,
  input: UpdateCourseInput,
  nowMs: number = Date.now(),
): Promise<Course> {
  const existing = await getCourseById(db, id);
  if (!existing) {
    throw new Error('Course not found.');
  }

  const name = input.name !== undefined ? input.name.trim() : existing.name;
  if (!name) {
    throw new Error('Course name is required.');
  }
  const code = input.code !== undefined ? input.code?.trim() || null : existing.code;
  const teacher = input.teacher !== undefined ? input.teacher?.trim() || null : existing.teacher;
  const color = input.color ?? existing.color;
  const archived = input.archived !== undefined ? input.archived : existing.archived;

  await db.runAsync(
    `UPDATE courses
     SET name = ?, code = ?, teacher = ?, color = ?, archived = ?, updated_at = ?
     WHERE id = ?`,
    [name, code, teacher, color, archived ? 1 : 0, nowMs, id],
  );

  return {
    ...existing,
    name,
    code,
    teacher,
    color,
    archived,
    updatedAt: nowMs,
  };
}

/**
 * Deletes a course and handles all referencing photo rows (active and soft-deleted)
 * inside a transaction so no photo row ever points to a deleted course.
 * - 'move_to_unsorted': sets course_id = NULL on all photos of this course.
 * - 'delete_photos': moves active photos to Recently deleted (deleted_at = nowMs, course_id = NULL)
 *   and clears course_id = NULL on any already soft-deleted photos.
 */
export async function deleteCourse(
  db: SqlExecutor,
  courseId: string,
  mode: DeleteCoursePhotoMode = 'move_to_unsorted',
  nowMs: number = Date.now(),
): Promise<void> {
  await db.withTransactionAsync(async () => {
    if (mode === 'move_to_unsorted') {
      await db.runAsync(
        'UPDATE photos SET course_id = NULL, updated_at = ? WHERE course_id = ?',
        [nowMs, courseId],
      );
    } else {
      await db.runAsync(
        `UPDATE photos
         SET course_id = NULL,
             deleted_at = COALESCE(deleted_at, ?),
             updated_at = ?
         WHERE course_id = ?`,
        [nowMs, nowMs, courseId],
      );
    }

    await db.runAsync('DELETE FROM courses WHERE id = ?', [courseId]);
  });
}

/**
 * Checks if restoring (unarchiving) a course would cause any of its slots
 * to overlap with slots of currently active courses.
 */
export async function findUnarchiveOverlapWarnings(
  db: SqlExecutor,
  courseId: string,
): Promise<SlotWithCourse[]> {
  const [courseSlots, activeSlots] = await Promise.all([
    listSlotsForCourse(db, courseId),
    listSlots(db, { activeCoursesOnly: true }),
  ]);

  const clashes: SlotWithCourse[] = [];
  for (const slot of courseSlots) {
    const clash = findOverlappingSlot(slot, activeSlots);
    if (clash) {
      const withCourse = activeSlots.find((s) => s.id === clash.id);
      if (withCourse && !clashes.some((c) => c.id === withCourse.id)) {
        clashes.push(withCourse);
      }
    }
  }
  return clashes;
}
