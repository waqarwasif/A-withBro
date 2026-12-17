import { findOverlappingSlot } from '../../domain/filing';
import { Slot, Weekday } from '../../domain/types';
import { generateUuid } from '../../domain/utils';
import { SqlExecutor } from '../sqliteTypes';

interface SlotRow {
  id: string;
  course_id: string;
  weekday: number;
  start_min: number;
  end_min: number;
}

export interface SlotWithCourse extends Slot {
  courseName: string;
  courseColor: string;
  courseArchived: boolean;
}

interface SlotWithCourseRow extends SlotRow {
  course_name: string;
  course_color: string;
  course_archived: number;
}

export interface SaveSlotInput {
  id?: string;
  courseId: string;
  weekday: Weekday;
  startMin: number;
  endMin: number;
}

export class SlotOverlapError extends Error {
  readonly clashingCourseName: string;
  readonly clashingSlot: SlotWithCourse;

  constructor(clashingSlot: SlotWithCourse) {
    super(`Overlaps with ${clashingSlot.courseName}`);
    this.name = 'SlotOverlapError';
    this.clashingCourseName = clashingSlot.courseName;
    this.clashingSlot = clashingSlot;
  }
}

function mapSlotRow(row: SlotRow): Slot {
  return {
    id: row.id,
    courseId: row.course_id,
    weekday: row.weekday as Weekday,
    startMin: row.start_min,
    endMin: row.end_min,
  };
}

function mapSlotWithCourseRow(row: SlotWithCourseRow): SlotWithCourse {
  return {
    ...mapSlotRow(row),
    courseName: row.course_name,
    courseColor: row.course_color,
    courseArchived: row.course_archived === 1,
  };
}

export async function listSlots(
  db: SqlExecutor,
  options: { activeCoursesOnly?: boolean } = {},
): Promise<SlotWithCourse[]> {
  const where = options.activeCoursesOnly ? 'WHERE c.archived = 0' : '';
  const rows = await db.getAllAsync<SlotWithCourseRow>(
    `SELECT s.*, c.name AS course_name, c.color AS course_color, c.archived AS course_archived
     FROM slots s
     JOIN courses c ON c.id = s.course_id
     ${where}
     ORDER BY s.weekday ASC, s.start_min ASC`,
  );
  return rows.map(mapSlotWithCourseRow);
}

export async function listSlotsForCourse(db: SqlExecutor, courseId: string): Promise<Slot[]> {
  const rows = await db.getAllAsync<SlotRow>(
    'SELECT * FROM slots WHERE course_id = ? ORDER BY weekday ASC, start_min ASC',
    [courseId],
  );
  return rows.map(mapSlotRow);
}

export async function saveSlot(db: SqlExecutor, input: SaveSlotInput): Promise<Slot> {
  if (input.weekday < 0 || input.weekday > 6) {
    throw new Error('Weekday must be between 0 (Sunday) and 6 (Saturday).');
  }
  if (input.startMin < 0 || input.endMin > 24 * 60 || input.endMin <= input.startMin) {
    throw new Error('End time must be after start time.');
  }

  const allSlots = await listSlots(db, { activeCoursesOnly: true });
  const clashing = findOverlappingSlot(
    {
      id: input.id,
      weekday: input.weekday,
      startMin: input.startMin,
      endMin: input.endMin,
    },
    allSlots,
  );

  if (clashing) {
    const clashingWithCourse = allSlots.find((s) => s.id === clashing.id)!;
    throw new SlotOverlapError(clashingWithCourse);
  }

  if (input.id) {
    const res = await db.runAsync(
      `UPDATE slots SET course_id = ?, weekday = ?, start_min = ?, end_min = ? WHERE id = ?`,
      [input.courseId, input.weekday, input.startMin, input.endMin, input.id],
    );
    if (res.changes === 0) {
      throw new Error('Slot not found.');
    }
    return {
      id: input.id,
      courseId: input.courseId,
      weekday: input.weekday,
      startMin: input.startMin,
      endMin: input.endMin,
    };
  }

  const id = generateUuid();
  await db.runAsync(
    `INSERT INTO slots (id, course_id, weekday, start_min, end_min) VALUES (?, ?, ?, ?, ?)`,
    [id, input.courseId, input.weekday, input.startMin, input.endMin],
  );

  return {
    id,
    courseId: input.courseId,
    weekday: input.weekday,
    startMin: input.startMin,
    endMin: input.endMin,
  };
}

export async function deleteSlot(db: SqlExecutor, slotId: string): Promise<void> {
  await db.runAsync('DELETE FROM slots WHERE id = ?', [slotId]);
}
