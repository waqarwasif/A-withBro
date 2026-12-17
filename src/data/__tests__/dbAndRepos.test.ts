import { DatabaseSync } from 'node:sqlite';
import { LATEST_SCHEMA_VERSION, runMigrations } from '../migrations';
import { createCourse, deleteCourse, listCourses, updateCourse } from '../repositories/coursesRepo';
import { listSlots, saveSlot, SlotOverlapError } from '../repositories/slotsRepo';
import { SqlExecutor } from '../sqliteTypes';
import { createNodeSqliteExecutor } from './nodeSqliteExecutor';

describe('Real SQLite schema, migrations, and repositories', () => {
  let rawDb: DatabaseSync;
  let db: SqlExecutor;

  beforeEach(async () => {
    rawDb = new DatabaseSync(':memory:');
    db = createNodeSqliteExecutor(rawDb);
    await runMigrations(db);
  });

  afterEach(() => {
    rawDb.close();
  });

  test('runs numbered migrations idempotently and enables foreign keys', async () => {
    const versionRow = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
    expect(versionRow?.user_version).toBe(LATEST_SCHEMA_VERSION);

    const fkRow = await db.getFirstAsync<{ foreign_keys: number }>('PRAGMA foreign_keys');
    expect(fkRow?.foreign_keys).toBe(1);

    // Running migrations again is a safe no-op
    const secondVersion = await runMigrations(db);
    expect(secondVersion).toBe(LATEST_SCHEMA_VERSION);
  });

  test('enforces case-insensitive unique course names', async () => {
    await createCourse(db, { name: 'Digital Logic', color: '#604CC3' });
    await expect(
      createCourse(db, { name: 'digital logic', color: '#0D9488' }),
    ).rejects.toThrow(/UNIQUE/i);
  });

  test('enforces SQLite CHECK and foreign key constraints on slots and photos', async () => {
    const course = await createCourse(db, { name: 'Physics', color: '#2563EB' });

    // Invalid weekday CHECK (7 is outside 0..6)
    await expect(
      db.runAsync(
        'INSERT INTO slots (id, course_id, weekday, start_min, end_min) VALUES (?, ?, ?, ?, ?)',
        ['s-bad-day', course.id, 7, 540, 600],
      ),
    ).rejects.toThrow(/CHECK/i);

    // Invalid time range CHECK (end_min <= start_min)
    await expect(
      db.runAsync(
        'INSERT INTO slots (id, course_id, weekday, start_min, end_min) VALUES (?, ?, ?, ?, ?)',
        ['s-bad-time', course.id, 1, 600, 540],
      ),
    ).rejects.toThrow(/CHECK/i);

    // Foreign key check on photos
    await expect(
      db.runAsync(
        `INSERT INTO photos (id, course_id, file_name, content_hash, source, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ['p-bad-fk', 'nonexistent-course', 'p.jpg', 'hash', 'camera', 1, 1],
      ),
    ).rejects.toThrow(/FOREIGN KEY/i);

    // Invalid source CHECK on photos
    await expect(
      db.runAsync(
        `INSERT INTO photos (id, course_id, file_name, content_hash, source, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ['p-bad-src', course.id, 'p.jpg', 'hash', 'download', 1, 1],
      ),
    ).rejects.toThrow(/CHECK/i);
  });

  test('saveSlot rejects overlapping slots with clashing course name and ignores archived courses', async () => {
    const c1 = await createCourse(db, { name: 'Linear Algebra', color: '#604CC3' });
    const c2 = await createCourse(db, { name: 'Calculus', color: '#0D9488' });

    await saveSlot(db, { courseId: c1.id, weekday: 1, startMin: 540, endMin: 600 });

    await expect(
      saveSlot(db, { courseId: c2.id, weekday: 1, startMin: 570, endMin: 630 }),
    ).rejects.toThrow(SlotOverlapError);

    try {
      await saveSlot(db, { courseId: c2.id, weekday: 1, startMin: 570, endMin: 630 });
    } catch (err) {
      expect(err).toBeInstanceOf(SlotOverlapError);
      expect((err as SlotOverlapError).clashingCourseName).toBe('Linear Algebra');
    }

    // Archiving Linear Algebra allows Calculus to use that time slot
    await updateCourse(db, c1.id, { archived: true });
    const saved = await saveSlot(db, { courseId: c2.id, weekday: 1, startMin: 570, endMin: 630 });
    expect(saved.courseId).toBe(c2.id);
    expect((await listSlots(db, { activeCoursesOnly: true })).length).toBe(1);
  });

  test('deleteCourse with move_to_unsorted clears course_id on active and soft-deleted photos', async () => {
    const course = await createCourse(db, { name: 'Chemistry', color: '#16A34A' });
    await saveSlot(db, { courseId: course.id, weekday: 2, startMin: 540, endMin: 600 });

    await db.runAsync(
      `INSERT INTO photos (id, course_id, file_name, content_hash, source, deleted_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ['p-active', course.id, 'p1.jpg', 'h1', 'camera', null, 100, 100],
    );
    await db.runAsync(
      `INSERT INTO photos (id, course_id, file_name, content_hash, source, deleted_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ['p-softdel', course.id, 'p2.jpg', 'h2', 'camera', 200, 100, 200],
    );

    await deleteCourse(db, course.id, 'move_to_unsorted', 500);

    expect(await listCourses(db, { includeArchived: true })).toHaveLength(0);
    expect(await listSlots(db)).toHaveLength(0);

    const photos = await db.getAllAsync<{ id: string; course_id: string | null; deleted_at: number | null }>(
      'SELECT id, course_id, deleted_at FROM photos ORDER BY id ASC',
    );
    expect(photos).toEqual([
      { id: 'p-active', course_id: null, deleted_at: null },
      { id: 'p-softdel', course_id: null, deleted_at: 200 },
    ]);
  });

  test('deleteCourse with delete_photos moves active photos to Recently deleted with course_id=NULL and clears soft-deleted photos', async () => {
    const course = await createCourse(db, { name: 'Biology', color: '#D97706' });

    await db.runAsync(
      `INSERT INTO photos (id, course_id, file_name, content_hash, source, deleted_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ['p-active', course.id, 'p1.jpg', 'h1', 'camera', null, 100, 100],
    );
    await db.runAsync(
      `INSERT INTO photos (id, course_id, file_name, content_hash, source, deleted_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ['p-softdel', course.id, 'p2.jpg', 'h2', 'camera', 250, 100, 250],
    );

    await deleteCourse(db, course.id, 'delete_photos', 999);

    const photos = await db.getAllAsync<{ id: string; course_id: string | null; deleted_at: number | null }>(
      'SELECT id, course_id, deleted_at FROM photos ORDER BY id ASC',
    );
    expect(photos).toEqual([
      { id: 'p-active', course_id: null, deleted_at: 999 },
      { id: 'p-softdel', course_id: null, deleted_at: 250 },
    ]);

    const dangling = await db.getFirstAsync<{ cnt: number }>(
      'SELECT COUNT(*) AS cnt FROM photos WHERE course_id = ?',
      [course.id],
    );
    expect(dangling?.cnt).toBe(0);
  });
});
