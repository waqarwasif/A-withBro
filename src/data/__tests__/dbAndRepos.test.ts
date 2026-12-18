import { DatabaseSync } from 'node:sqlite';
import { LATEST_SCHEMA_VERSION, runMigrations } from '../migrations';
import {
  createCourse,
  deleteCourse,
  findUnarchiveOverlapWarnings,
  listCourses,
  updateCourse,
} from '../repositories/coursesRepo';
import {
  deletePhotosPermanently,
  findPhotosByHashes,
  getPhotoCountsByCourse,
  getPhotoCountsForDate,
  insertPhoto,
  listPhotosByCourse,
  listRecentlyDeletedPhotos,
  movePhotosToCourse,
  purgeExpiredDeletedPhotos,
  restorePhotos,
  softDeletePhotos,
  updatePhotoLectureDate,
} from '../repositories/photosRepo';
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

  test('photosRepo supports insert, date sorting, counts, move, soft-delete, restore, and permanent delete', async () => {
    const c1 = await createCourse(db, { name: 'Algorithms', color: '#604CC3' });
    const c2 = await createCourse(db, { name: 'Databases', color: '#0D9488' });

    await insertPhoto(
      db,
      {
        id: 'p1',
        courseId: c1.id,
        fileName: 'p1.jpg',
        contentHash: 'h1',
        capturedAt: 1000,
        lectureDate: '2026-12-10',
        source: 'camera',
        width: 1200,
        height: 1600,
        bytes: 50000,
      },
      1000,
    );
    await insertPhoto(
      db,
      {
        id: 'p2',
        courseId: c1.id,
        fileName: 'p2.jpg',
        contentHash: 'h2',
        capturedAt: 2000,
        lectureDate: '2026-12-16',
        source: 'camera',
        width: 1200,
        height: 1600,
        bytes: 60000,
      },
      2000,
    );
    await insertPhoto(
      db,
      {
        id: 'p3',
        courseId: null,
        fileName: 'p3.jpg',
        contentHash: 'h3',
        capturedAt: 3000,
        lectureDate: '2026-12-16',
        source: 'camera',
        width: 1200,
        height: 1600,
        bytes: 70000,
      },
      3000,
    );

    const desc = await listPhotosByCourse(db, c1.id, 'desc');
    expect(desc.map((p) => p.id)).toEqual(['p2', 'p1']);
    const asc = await listPhotosByCourse(db, c1.id, 'asc');
    expect(asc.map((p) => p.id)).toEqual(['p1', 'p2']);

    const counts = await getPhotoCountsByCourse(db);
    expect(counts.byCourse[c1.id]).toBe(2);
    expect(counts.unsorted).toBe(1);
    expect(await getPhotoCountsForDate(db, '2026-12-16')).toEqual({ [c1.id]: 1 });

    await movePhotosToCourse(db, ['p1'], c2.id, 4000);
    expect((await listPhotosByCourse(db, c2.id)).map((p) => p.id)).toEqual(['p1']);

    await softDeletePhotos(db, ['p2'], 5000);
    expect((await listPhotosByCourse(db, c1.id)).length).toBe(0);
    expect((await listRecentlyDeletedPhotos(db)).map((p) => p.id)).toEqual(['p2']);

    await restorePhotos(db, ['p2'], 6000);
    expect((await listPhotosByCourse(db, c1.id)).map((p) => p.id)).toEqual(['p2']);

    const removedFiles = await deletePhotosPermanently(db, ['p1']);
    expect(removedFiles).toEqual(['p1.jpg']);
    expect((await listPhotosByCourse(db, c2.id)).length).toBe(0);
  });

  test('purgeExpiredDeletedPhotos removes only photos deleted more than 30 days ago', async () => {
    const course = await createCourse(db, { name: 'Networks', color: '#2563EB' });
    const dayMs = 24 * 60 * 60 * 1000;
    const now = 100 * dayMs;

    await insertPhoto(db, {
      id: 'p-old',
      courseId: course.id,
      fileName: 'old.jpg',
      contentHash: 'h-old',
      capturedAt: 1000,
      lectureDate: '2026-11-01',
      source: 'camera',
      width: 100,
      height: 100,
      bytes: 100,
    });
    await insertPhoto(db, {
      id: 'p-recent',
      courseId: course.id,
      fileName: 'recent.jpg',
      contentHash: 'h-rec',
      capturedAt: 2000,
      lectureDate: '2026-12-01',
      source: 'camera',
      width: 100,
      height: 100,
      bytes: 100,
    });

    await softDeletePhotos(db, ['p-old'], now - 31 * dayMs);
    await softDeletePhotos(db, ['p-recent'], now - 10 * dayMs);

    const purged = await purgeExpiredDeletedPhotos(db, now, 30);
    expect(purged).toEqual(['old.jpg']);
    expect((await listRecentlyDeletedPhotos(db)).map((p) => p.id)).toEqual(['p-recent']);
  });

  test('findUnarchiveOverlapWarnings detects slot clashes before restoring an archived course', async () => {
    const c1 = await createCourse(db, { name: 'OS', color: '#604CC3' });
    const c2 = await createCourse(db, { name: 'Compilers', color: '#D97706' });

    await saveSlot(db, { courseId: c1.id, weekday: 3, startMin: 600, endMin: 660 });
    await updateCourse(db, c1.id, { archived: true });

    // While c1 is archived, c2 can book the same Wednesday 10:00-11:00 slot
    await saveSlot(db, { courseId: c2.id, weekday: 3, startMin: 600, endMin: 660 });

    const warnings = await findUnarchiveOverlapWarnings(db, c1.id);
    expect(warnings).toHaveLength(1);
    expect(warnings[0].courseName).toBe('Compilers');
  });

  test('findPhotosByHashes distinguishes active duplicates from Recently deleted matches', async () => {
    const course = await createCourse(db, { name: 'Physics II', color: '#2563EB' });

    await insertPhoto(db, {
      id: 'p-act',
      courseId: course.id,
      fileName: 'a.jpg',
      contentHash: 'hash-active',
      capturedAt: 1000,
      lectureDate: '2026-12-16',
      source: 'import',
      width: 100,
      height: 100,
      bytes: 100,
    });
    await insertPhoto(db, {
      id: 'p-del',
      courseId: course.id,
      fileName: 'd.jpg',
      contentHash: 'hash-deleted',
      capturedAt: 2000,
      lectureDate: '2026-12-15',
      source: 'import',
      width: 100,
      height: 100,
      bytes: 100,
    });
    await softDeletePhotos(db, ['p-del'], 5000);

    const matches = await findPhotosByHashes(db, ['hash-active', 'hash-deleted', 'hash-new']);
    const activeMatch = matches.find((m) => m.contentHash === 'hash-active');
    const deletedMatch = matches.find((m) => m.contentHash === 'hash-deleted');
    const newMatch = matches.find((m) => m.contentHash === 'hash-new');

    expect(activeMatch?.deletedAt).toBeNull();
    expect(deletedMatch?.deletedAt).toBe(5000);
    expect(newMatch).toBeUndefined();
  });

  test('updatePhotoLectureDate sets lecture_date on an unknown-date photo', async () => {
    const course = await createCourse(db, { name: 'History', color: '#7C3AED' });
    await insertPhoto(db, {
      id: 'p-nodate',
      courseId: course.id,
      fileName: 'nd.jpg',
      contentHash: 'h-nd',
      capturedAt: null,
      lectureDate: null,
      source: 'import',
      width: 800,
      height: 600,
      bytes: 12000,
    });

    await updatePhotoLectureDate(db, 'p-nodate', '2026-12-18', 9000);
    const list = await listPhotosByCourse(db, course.id);
    expect(list[0].lectureDate).toBe('2026-12-18');
  });
});
