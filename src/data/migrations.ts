import { SqlExecutor } from './sqliteTypes';

export interface Migration {
  version: number;
  name: string;
  sql: string;
}

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'initial_schema',
    sql: `
      CREATE TABLE IF NOT EXISTS courses (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL COLLATE NOCASE UNIQUE,
        code TEXT,
        teacher TEXT,
        color TEXT NOT NULL,
        archived INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS slots (
        id TEXT PRIMARY KEY,
        course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
        weekday INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
        start_min INTEGER NOT NULL,
        end_min INTEGER NOT NULL,
        CHECK (end_min > start_min)
      );

      CREATE TABLE IF NOT EXISTS photos (
        id TEXT PRIMARY KEY,
        course_id TEXT REFERENCES courses(id),
        file_name TEXT NOT NULL,
        content_hash TEXT NOT NULL,
        captured_at INTEGER,
        lecture_date TEXT,
        source TEXT NOT NULL CHECK (source IN ('camera','import')),
        width INTEGER,
        height INTEGER,
        bytes INTEGER,
        deleted_at INTEGER,
        drive_file_id TEXT,
        backup_state TEXT NOT NULL DEFAULT 'pending',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_photos_course_date ON photos(course_id, lecture_date);
      CREATE INDEX IF NOT EXISTS idx_photos_hash ON photos(content_hash);

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `,
  },
];

export const LATEST_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;

/**
 * Configures SQLite pragmas and applies any pending numbered migrations
 * inside a transaction, tracking progress via PRAGMA user_version.
 */
export async function runMigrations(db: SqlExecutor): Promise<number> {
  await db.execAsync('PRAGMA foreign_keys = ON;');
  await db.execAsync('PRAGMA journal_mode = WAL;');

  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let currentVersion = row?.user_version ?? 0;

  for (const migration of MIGRATIONS) {
    if (migration.version > currentVersion) {
      await db.withTransactionAsync(async () => {
        await db.execAsync(migration.sql);
        await db.execAsync(`PRAGMA user_version = ${migration.version};`);
      });
      currentVersion = migration.version;
    }
  }

  return currentVersion;
}
