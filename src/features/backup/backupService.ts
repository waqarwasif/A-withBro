import {
  applyRestoredManifest,
  buildLocalManifest,
  countPhotosNeedingBackup,
  getOrCreateLocalDeviceId,
  listPendingDriveDeletes,
  listPhotosNeedingBackup,
  markPhotoBackupError,
  markPhotoUploaded,
  removePendingDriveDelete,
} from '../../data/repositories/backupRepo';
import { getSetting, setSetting } from '../../data/repositories/settingsRepo';
import { SqlExecutor } from '../../data/sqliteTypes';
import {
  AuthRequiredError,
  BackupManifest,
  DriveApiError,
  isForeignManifest,
  retryWithBackoff,
} from '../../domain/backup';

export const BACKUP_ENABLED_KEY = 'backup_enabled';
export const BACKUP_WIFI_ONLY_KEY = 'backup_wifi_only';
export const LAST_BACKUP_AT_KEY = 'last_backup_at';
export const LAST_BACKUP_ERROR_KEY = 'last_backup_error';

export interface BackupStatus {
  enabled: boolean;
  wifiOnly: boolean;
  lastBackupAt: number | null;
  pendingCount: number;
  lastError: string | null;
}

export interface NetworkCheckResult {
  isConnected: boolean;
  isWifi: boolean;
}

export interface BackupGateway {
  getNetworkState(): Promise<NetworkCheckResult>;
  getAccessToken(): Promise<string>;
  findOrCreateAppFolder(token: string): Promise<string>;
  findOrCreatePhotosFolder(token: string, appFolderId: string): Promise<string>;
  findManifestFileId(token: string, appFolderId: string): Promise<string | null>;
  downloadManifest(token: string, fileId: string): Promise<BackupManifest>;
  uploadManifestResumable(
    token: string,
    appFolderId: string,
    existingFileId: string | null,
    manifest: BackupManifest,
  ): Promise<string>;
  uploadPhotoResumable(
    token: string,
    photosFolderId: string,
    fileName: string,
    localUri: string,
    existingDriveFileId?: string | null,
  ): Promise<string>;
  downloadPhotoFromDrive(token: string, driveFileId: string, fileName: string): Promise<void>;
  deleteDriveFile(token: string, driveFileId: string): Promise<void>;
  getPhotoFileUri(fileName: string): string;
  findMissingPhotoFiles(fileNames: readonly string[]): string[];
  sleepFn?: (ms: number) => Promise<void>;
}

export type BackupSyncOutcome =
  | { status: 'disabled' }
  | { status: 'blocked'; reason: string }
  | { status: 'needs_restore'; remoteDeviceId: string }
  | { status: 'synced'; uploadedCount: number; deletedCount: number };

export async function getBackupStatus(db: SqlExecutor): Promise<BackupStatus> {
  const [enabledRaw, wifiOnlyRaw, lastBackupRaw, lastError, pendingCount] = await Promise.all([
    getSetting(db, BACKUP_ENABLED_KEY),
    getSetting(db, BACKUP_WIFI_ONLY_KEY),
    getSetting(db, LAST_BACKUP_AT_KEY),
    getSetting(db, LAST_BACKUP_ERROR_KEY),
    countPhotosNeedingBackup(db),
  ]);

  return {
    enabled: enabledRaw === '1',
    wifiOnly: wifiOnlyRaw !== '0', // Wi-Fi only is ON by default (PRD F8)
    lastBackupAt: lastBackupRaw ? Number(lastBackupRaw) : null,
    pendingCount,
    lastError: lastError || null,
  };
}

export async function setBackupEnabled(db: SqlExecutor, enabled: boolean): Promise<void> {
  await setSetting(db, BACKUP_ENABLED_KEY, enabled ? '1' : '0');
}

export async function setBackupWifiOnly(db: SqlExecutor, wifiOnly: boolean): Promise<void> {
  await setSetting(db, BACKUP_WIFI_ONLY_KEY, wifiOnly ? '1' : '0');
}

function shouldRetryDriveCall(err: unknown): boolean {
  if (err instanceof AuthRequiredError) return false;
  if (err instanceof DriveApiError) {
    if (err.isQuotaExceeded || err.isAuthError) return false;
    return err.isRetryable;
  }
  return true;
}

function formatBackupError(err: unknown): string {
  if (err instanceof AuthRequiredError) {
    return 'Backup paused. Sign in with Google to back up.';
  }
  if (err instanceof DriveApiError && err.isQuotaExceeded) {
    return 'Backup paused. Your Google Drive is full. Photos are still on this phone.';
  }
  return err instanceof Error ? err.message : 'Backup paused due to an error.';
}

export async function runBackupSync(
  db: SqlExecutor,
  gateway: BackupGateway,
  options: { nowMs?: number } = {},
): Promise<BackupSyncOutcome> {
  const status = await getBackupStatus(db);
  if (!status.enabled) {
    return { status: 'disabled' };
  }

  const net = await gateway.getNetworkState();
  if (!net.isConnected) {
    const reason = 'Backup paused. No internet connection. Photos are still on this phone.';
    await setSetting(db, LAST_BACKUP_ERROR_KEY, reason);
    return { status: 'blocked', reason };
  }

  if (status.wifiOnly && !net.isWifi) {
    const reason = 'Backup paused. Waiting for Wi-Fi.';
    await setSetting(db, LAST_BACKUP_ERROR_KEY, reason);
    return { status: 'blocked', reason };
  }

  let token: string;
  try {
    token = await gateway.getAccessToken();
  } catch (err) {
    const reason = formatBackupError(err);
    await setSetting(db, LAST_BACKUP_ERROR_KEY, reason);
    return { status: 'blocked', reason };
  }

  try {
    const appFolderId = await retryWithBackoff(
      () => gateway.findOrCreateAppFolder(token),
      { shouldRetry: shouldRetryDriveCall, sleepFn: gateway.sleepFn },
    );
    const photosFolderId = await retryWithBackoff(
      () => gateway.findOrCreatePhotosFolder(token, appFolderId),
      { shouldRetry: shouldRetryDriveCall, sleepFn: gateway.sleepFn },
    );
    const manifestFileId = await retryWithBackoff(
      () => gateway.findManifestFileId(token, appFolderId),
      { shouldRetry: shouldRetryDriveCall, sleepFn: gateway.sleepFn },
    );

    const localDeviceId = await getOrCreateLocalDeviceId(db);
    if (manifestFileId) {
      const remoteManifest = await retryWithBackoff(
        () => gateway.downloadManifest(token, manifestFileId),
        { shouldRetry: shouldRetryDriveCall, sleepFn: gateway.sleepFn },
      );
      if (isForeignManifest(remoteManifest, localDeviceId)) {
        const reason =
          'A backup from another phone was found on Google Drive. Restore it before uploading.';
        await setSetting(db, LAST_BACKUP_ERROR_KEY, reason);
        return { status: 'needs_restore', remoteDeviceId: remoteManifest.deviceId };
      }
    }

    let deletedCount = 0;
    const pendingDeletes = await listPendingDriveDeletes(db);
    for (const driveId of pendingDeletes) {
      await retryWithBackoff(
        () => gateway.deleteDriveFile(token, driveId),
        { shouldRetry: shouldRetryDriveCall, sleepFn: gateway.sleepFn },
      );
      await removePendingDriveDelete(db, driveId);
      deletedCount += 1;
    }

    let uploadedCount = 0;
    const pendingPhotos = await listPhotosNeedingBackup(db);
    for (const photo of pendingPhotos) {
      try {
        const driveId = await retryWithBackoff(
          () =>
            gateway.uploadPhotoResumable(
              token,
              photosFolderId,
              photo.fileName,
              gateway.getPhotoFileUri(photo.fileName),
              photo.driveFileId,
            ),
          { shouldRetry: shouldRetryDriveCall, sleepFn: gateway.sleepFn },
        );
        await markPhotoUploaded(db, photo.id, driveId);
        uploadedCount += 1;
      } catch (err) {
        await markPhotoBackupError(db, photo.id);
        throw err;
      }
    }

    const nowMs = options.nowMs ?? Date.now();
    const manifest = await buildLocalManifest(db, localDeviceId, nowMs);
    await retryWithBackoff(
      () => gateway.uploadManifestResumable(token, appFolderId, manifestFileId, manifest),
      { shouldRetry: shouldRetryDriveCall, sleepFn: gateway.sleepFn },
    );

    await setSetting(db, LAST_BACKUP_AT_KEY, String(nowMs));
    await setSetting(db, LAST_BACKUP_ERROR_KEY, '');

    return { status: 'synced', uploadedCount, deletedCount };
  } catch (err) {
    const reason = formatBackupError(err);
    await setSetting(db, LAST_BACKUP_ERROR_KEY, reason);
    return { status: 'blocked', reason };
  }
}

export interface RestoreProgress {
  current: number;
  total: number;
}

export async function restoreFromDrive(
  db: SqlExecutor,
  gateway: BackupGateway,
  options: {
    onProgress?: (progress: RestoreProgress) => void;
    nowMs?: number;
  } = {},
): Promise<{ coursesCount: number; downloadedPhotos: number }> {
  const token = await gateway.getAccessToken();
  const appFolderId = await gateway.findOrCreateAppFolder(token);
  const manifestFileId = await gateway.findManifestFileId(token, appFolderId);

  if (!manifestFileId) {
    throw new Error('No A+withbro backup found in your Google Drive.');
  }

  const manifest = await retryWithBackoff(
    () => gateway.downloadManifest(token, manifestFileId),
    { shouldRetry: shouldRetryDriveCall, sleepFn: gateway.sleepFn },
  );

  await applyRestoredManifest(db, manifest);

  const photosWithDriveId = manifest.photos.filter((p) => Boolean(p.driveFileId));
  const missingSet = new Set(
    gateway.findMissingPhotoFiles(photosWithDriveId.map((p) => p.fileName)),
  );
  const toDownload = photosWithDriveId.filter((p) => missingSet.has(p.fileName));

  let downloaded = 0;
  const total = toDownload.length;
  for (const photo of toDownload) {
    downloaded += 1;
    options.onProgress?.({ current: downloaded, total });
    await retryWithBackoff(
      () => gateway.downloadPhotoFromDrive(token, photo.driveFileId!, photo.fileName),
      { shouldRetry: shouldRetryDriveCall, sleepFn: gateway.sleepFn },
    );
  }

  // Adopt the restored manifest's deviceId on this phone so subsequent backups
  // from this restored phone can update the manifest cleanly.
  await setSetting(db, 'local_device_id', manifest.deviceId);
  await setSetting(db, BACKUP_ENABLED_KEY, '1');
  await setSetting(db, LAST_BACKUP_AT_KEY, String(options.nowMs ?? Date.now()));
  await setSetting(db, LAST_BACKUP_ERROR_KEY, '');

  return {
    coursesCount: manifest.courses.length,
    downloadedPhotos: downloaded,
  };
}
