import { DatabaseSync } from 'node:sqlite';
import { createNodeSqliteExecutor } from '../../../data/__tests__/nodeSqliteExecutor';
import { runMigrations } from '../../../data/migrations';
import {
  enqueueDriveDeletes,
  getOrCreateLocalDeviceId,
} from '../../../data/repositories/backupRepo';
import { createCourse, listCourses } from '../../../data/repositories/coursesRepo';
import {
  insertPhoto,
  listPhotosByCourse,
  softDeletePhotos,
} from '../../../data/repositories/photosRepo';
import { listSlots } from '../../../data/repositories/slotsRepo';
import { SqlExecutor } from '../../../data/sqliteTypes';
import {
  BACKUP_MANIFEST_SCHEMA_VERSION,
  BackupManifest,
  DriveApiError,
} from '../../../domain/backup';
import {
  BackupGateway,
  getBackupStatus,
  restoreFromDrive,
  runBackupSync,
  setBackupEnabled,
  setBackupWifiOnly,
} from '../backupService';

function createMockGateway(overrides: Partial<BackupGateway> = {}): BackupGateway {
  return {
    getNetworkState: async () => ({ isConnected: true, isWifi: true }),
    getAccessToken: async () => 'mock-token',
    findOrCreateAppFolder: async () => 'folder-app',
    findOrCreatePhotosFolder: async () => 'folder-photos',
    findManifestFileId: async () => null,
    downloadManifest: async () => {
      throw new Error('No manifest');
    },
    uploadManifestResumable: async () => 'manifest-id',
    uploadPhotoResumable: async (_t, _pf, fileName) => `drive-${fileName}`,
    downloadPhotoFromDrive: async () => {},
    deleteDriveFile: async () => {},
    getPhotoFileUri: (fileName) => `file:///mock/${fileName}`,
    findMissingPhotoFiles: () => [],
    sleepFn: async () => {},
    ...overrides,
  };
}

describe('backupService (sync and restore with mocked Drive + real SQLite)', () => {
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

  test('enforces enabled, offline, and Wi-Fi-only rules', async () => {
    expect((await runBackupSync(db, createMockGateway())).status).toBe('disabled');

    await setBackupEnabled(db, true);

    const offline = await runBackupSync(
      db,
      createMockGateway({
        getNetworkState: async () => ({ isConnected: false, isWifi: false }),
      }),
    );
    expect(offline).toEqual({
      status: 'blocked',
      reason: 'Backup paused. No internet connection. Photos are still on this phone.',
    });

    // Wi-Fi only is true by default -> cellular is blocked
    const cellularBlocked = await runBackupSync(
      db,
      createMockGateway({
        getNetworkState: async () => ({ isConnected: true, isWifi: false }),
      }),
    );
    expect(cellularBlocked).toEqual({
      status: 'blocked',
      reason: 'Backup paused. Waiting for Wi-Fi.',
    });

    // Turning Wi-Fi only off allows cellular upload
    await setBackupWifiOnly(db, false);
    const cellularAllowed = await runBackupSync(
      db,
      createMockGateway({
        getNetworkState: async () => ({ isConnected: true, isWifi: false }),
      }),
      { nowMs: 12345 },
    );
    expect(cellularAllowed).toEqual({ status: 'synced', uploadedCount: 0, deletedCount: 0 });
  });

  test('uploads active photos, processes pending deletes, skips soft-deleted uploads, and reports Drive full', async () => {
    await setBackupEnabled(db, true);
    const course = await createCourse(db, { name: 'Calculus', color: '#604CC3' });
    await insertPhoto(db, {
      id: 'p-active',
      courseId: course.id,
      fileName: 'p-active.jpg',
      contentHash: 'h1',
      capturedAt: 1000,
      lectureDate: '2026-12-18',
      source: 'camera',
      width: 100,
      height: 100,
      bytes: 100,
    });
    await insertPhoto(db, {
      id: 'p-deleted',
      courseId: course.id,
      fileName: 'p-deleted.jpg',
      contentHash: 'h2',
      capturedAt: 2000,
      lectureDate: '2026-12-18',
      source: 'camera',
      width: 100,
      height: 100,
      bytes: 100,
    });
    await softDeletePhotos(db, ['p-deleted'], 3000);
    await enqueueDriveDeletes(db, ['old-drive-id']);

    const uploadedFiles: string[] = [];
    const deletedDriveIds: string[] = [];
    let uploadedManifest: BackupManifest | null = null;

    const res = await runBackupSync(
      db,
      createMockGateway({
        uploadPhotoResumable: async (_t, _pf, fileName) => {
          uploadedFiles.push(fileName);
          return `drive-${fileName}`;
        },
        deleteDriveFile: async (_t, driveId) => {
          deletedDriveIds.push(driveId);
        },
        uploadManifestResumable: async (_t, _af, _ef, manifest) => {
          uploadedManifest = manifest;
          return 'manifest-1';
        },
      }),
      { nowMs: 50000 },
    );

    expect(res).toEqual({ status: 'synced', uploadedCount: 1, deletedCount: 1 });
    expect(uploadedFiles).toEqual(['p-active.jpg']);
    expect(deletedDriveIds).toEqual(['old-drive-id']);
    expect(uploadedManifest).not.toBeNull();

    const status = await getBackupStatus(db);
    expect(status.pendingCount).toBe(0);
    expect(status.lastBackupAt).toBe(50000);
    expect(status.lastError).toBeNull();

    // Drive full error surfaces exact copy
    await insertPhoto(db, {
      id: 'p-2',
      courseId: course.id,
      fileName: 'p-2.jpg',
      contentHash: 'h3',
      capturedAt: 4000,
      lectureDate: '2026-12-18',
      source: 'camera',
      width: 100,
      height: 100,
      bytes: 100,
    });

    const quotaRes = await runBackupSync(
      db,
      createMockGateway({
        uploadPhotoResumable: async () => {
          throw new DriveApiError('Quota exceeded', 403, 'storageQuotaExceeded');
        },
      }),
    );
    expect(quotaRes).toEqual({
      status: 'blocked',
      reason: 'Backup paused. Your Google Drive is full. Photos are still on this phone.',
    });
  });

  test('asks to restore instead of overwriting when manifest came from another device', async () => {
    await setBackupEnabled(db, true);
    await getOrCreateLocalDeviceId(db);

    let manifestOverwritten = false;
    const foreignManifest: BackupManifest = {
      schemaVersion: BACKUP_MANIFEST_SCHEMA_VERSION,
      deviceId: 'other-phone-uuid',
      updatedAt: 9999,
      courses: [],
      slots: [],
      photos: [],
    };

    const res = await runBackupSync(
      db,
      createMockGateway({
        findManifestFileId: async () => 'manifest-remote',
        downloadManifest: async () => foreignManifest,
        uploadManifestResumable: async () => {
          manifestOverwritten = true;
          return 'manifest-remote';
        },
      }),
    );

    expect(res).toEqual({ status: 'needs_restore', remoteDeviceId: 'other-phone-uuid' });
    expect(manifestOverwritten).toBe(false);
  });

  test('restoreFromDrive rebuilds DB and downloads missing photos idempotently', async () => {
    const remoteManifest: BackupManifest = {
      schemaVersion: BACKUP_MANIFEST_SCHEMA_VERSION,
      deviceId: 'old-phone',
      updatedAt: 8888,
      courses: [
        {
          id: 'c1',
          name: 'Digital Logic',
          code: 'CS-201',
          teacher: null,
          color: '#604CC3',
          archived: false,
          createdAt: 100,
          updatedAt: 100,
        },
      ],
      slots: [
        { id: 's1', courseId: 'c1', weekday: 1, startMin: 540, endMin: 600 },
      ],
      photos: [
        {
          id: 'p1',
          courseId: 'c1',
          fileName: 'p1.jpg',
          contentHash: 'h1',
          capturedAt: 1000,
          lectureDate: '2026-12-18',
          source: 'camera',
          width: 1200,
          height: 1600,
          bytes: 50000,
          deletedAt: null,
          driveFileId: 'drive-p1',
          backupState: 'uploaded',
          createdAt: 1000,
          updatedAt: 1000,
        },
      ],
    };

    const downloaded: string[] = [];
    let missing = ['p1.jpg'];

    const gateway = createMockGateway({
      findManifestFileId: async () => 'manifest-remote',
      downloadManifest: async () => remoteManifest,
      findMissingPhotoFiles: () => missing,
      downloadPhotoFromDrive: async (_t, _id, fileName) => {
        downloaded.push(fileName);
        missing = []; // Now present on disk
      },
    });

    const first = await restoreFromDrive(db, gateway, { nowMs: 70000 });
    expect(first).toEqual({ coursesCount: 1, downloadedPhotos: 1 });
    expect(downloaded).toEqual(['p1.jpg']);
    expect((await listCourses(db)).map((c) => c.name)).toEqual(['Digital Logic']);
    expect((await listSlots(db)).map((s) => s.id)).toEqual(['s1']);
    expect((await listPhotosByCourse(db, 'c1')).map((p) => p.id)).toEqual(['p1']);

    // Running restore again after interruption is idempotent and skips already-downloaded files
    const second = await restoreFromDrive(db, gateway, { nowMs: 71000 });
    expect(second).toEqual({ coursesCount: 1, downloadedPhotos: 0 });
    expect(downloaded).toEqual(['p1.jpg']);
  });
});
