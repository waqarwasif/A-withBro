import { Course, Photo, Slot } from './types';

export const BACKUP_MANIFEST_SCHEMA_VERSION = 1;

export class AuthRequiredError extends Error {
  constructor(message: string = 'Sign in with Google to back up.') {
    super(message);
    this.name = 'AuthRequiredError';
  }
}

export class DriveApiError extends Error {
  readonly status: number;
  readonly isQuotaExceeded: boolean;
  readonly isAuthError: boolean;
  readonly isRetryable: boolean;

  constructor(message: string, status: number, reason?: string) {
    super(message);
    this.name = 'DriveApiError';
    this.status = status;
    this.isQuotaExceeded =
      status === 507 ||
      (status === 403 &&
        (reason === 'storageQuotaExceeded' || reason === 'insufficientStorage'));
    this.isAuthError = status === 401;
    this.isRetryable = status >= 500 || status === 429 || status === 408;
  }
}

export interface BackupManifest {
  schemaVersion: number;
  deviceId: string;
  updatedAt: number;
  courses: Course[];
  slots: Slot[];
  photos: Photo[];
}

export function serializeManifest(manifest: BackupManifest): string {
  return JSON.stringify(manifest);
}

export function parseManifest(raw: string): BackupManifest {
  const parsed = JSON.parse(raw) as Partial<BackupManifest>;
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    typeof parsed.schemaVersion !== 'number' ||
    typeof parsed.deviceId !== 'string' ||
    !Array.isArray(parsed.courses) ||
    !Array.isArray(parsed.slots) ||
    !Array.isArray(parsed.photos)
  ) {
    throw new Error('Invalid backup manifest format.');
  }
  return {
    schemaVersion: parsed.schemaVersion,
    deviceId: parsed.deviceId,
    updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    courses: parsed.courses,
    slots: parsed.slots,
    photos: parsed.photos,
  };
}

/**
 * v1 supports one active phone per account.
 * Returns true if the remote manifest was written by a different device.
 */
export function isForeignManifest(
  manifest: BackupManifest | null,
  localDeviceId: string,
): boolean {
  if (!manifest) return false;
  return manifest.deviceId !== localDeviceId;
}

export function computeBackoffDelayMs(
  attemptIndex: number,
  baseDelayMs: number = 2000,
  maxDelayMs: number = 60000,
): number {
  const exp = Math.pow(2, Math.max(0, attemptIndex));
  return Math.min(maxDelayMs, baseDelayMs * exp);
}

export async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  options: {
    maxAttempts?: number;
    baseDelayMs?: number;
    maxDelayMs?: number;
    shouldRetry?: (err: unknown) => boolean;
    sleepFn?: (ms: number) => Promise<void>;
  } = {},
): Promise<T> {
  const maxAttempts = options.maxAttempts ?? 4;
  const baseDelayMs = options.baseDelayMs ?? 2000;
  const maxDelayMs = options.maxDelayMs ?? 60000;
  const shouldRetry = options.shouldRetry ?? (() => true);
  const sleepFn =
    options.sleepFn ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));

  let lastError: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const isLast = attempt >= maxAttempts - 1;
      if (isLast || !shouldRetry(err)) {
        throw err;
      }
      const delay = computeBackoffDelayMs(attempt, baseDelayMs, maxDelayMs);
      await sleepFn(delay);
    }
  }
  throw lastError;
}
