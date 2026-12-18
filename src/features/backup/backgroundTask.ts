import * as BackgroundTask from 'expo-background-task';
import * as SQLite from 'expo-sqlite';
import * as TaskManager from 'expo-task-manager';
import { createExpoSqlExecutor, DATABASE_NAME } from '../../data/db';
import { runMigrations } from '../../data/migrations';
import { runBackupSync } from './backupService';
import { defaultBackupGateway } from './defaultGateway';

export const BACKUP_TASK_NAME = 'apluswithbro-drive-backup';

TaskManager.defineTask(BACKUP_TASK_NAME, async () => {
  try {
    const db = await SQLite.openDatabaseAsync(DATABASE_NAME);
    const executor = createExpoSqlExecutor(db);
    await runMigrations(executor);
    const outcome = await runBackupSync(executor, defaultBackupGateway);
    if (outcome.status === 'blocked' || outcome.status === 'needs_restore') {
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch (err) {
    console.warn('Background backup task failed:', err);
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

export async function registerBackupTaskAsync(): Promise<void> {
  try {
    await BackgroundTask.registerTaskAsync(BACKUP_TASK_NAME, {
      minimumInterval: 15,
    });
  } catch (err) {
    console.warn('Could not register background backup task:', err);
  }
}

export async function unregisterBackupTaskAsync(): Promise<void> {
  try {
    await BackgroundTask.unregisterTaskAsync(BACKUP_TASK_NAME);
  } catch {
    // Ignore if not registered
  }
}
