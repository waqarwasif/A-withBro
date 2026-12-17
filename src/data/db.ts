import type { SQLiteDatabase } from 'expo-sqlite';
import { runMigrations } from './migrations';
import { SqlBindValue, SqlExecutor, SqlRunResult } from './sqliteTypes';

export const DATABASE_NAME = 'apluswithbro.db';

/**
 * Wraps an expo-sqlite SQLiteDatabase in our SqlExecutor interface.
 */
export function createExpoSqlExecutor(db: SQLiteDatabase): SqlExecutor {
  return {
    async execAsync(sql: string): Promise<void> {
      await db.execAsync(sql);
    },
    async runAsync(sql: string, params: SqlBindValue[] = []): Promise<SqlRunResult> {
      const res = await db.runAsync(sql, params);
      return {
        changes: res.changes,
        lastInsertRowId: res.lastInsertRowId,
      };
    },
    async getFirstAsync<T>(sql: string, params: SqlBindValue[] = []): Promise<T | null> {
      return db.getFirstAsync<T>(sql, params);
    },
    async getAllAsync<T>(sql: string, params: SqlBindValue[] = []): Promise<T[]> {
      return db.getAllAsync<T>(sql, params);
    },
    async withTransactionAsync<T>(fn: () => Promise<T>): Promise<T> {
      let result!: T;
      await db.withTransactionAsync(async () => {
        result = await fn();
      });
      return result;
    },
  };
}

export async function migrateDbIfNeeded(db: SQLiteDatabase): Promise<void> {
  const executor = createExpoSqlExecutor(db);
  await runMigrations(executor);
}
