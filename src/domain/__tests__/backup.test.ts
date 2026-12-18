import {
  BACKUP_MANIFEST_SCHEMA_VERSION,
  BackupManifest,
  computeBackoffDelayMs,
  isForeignManifest,
  parseManifest,
  retryWithBackoff,
  serializeManifest,
} from '../backup';

describe('backup manifest & retry helpers', () => {
  const sampleManifest: BackupManifest = {
    schemaVersion: BACKUP_MANIFEST_SCHEMA_VERSION,
    deviceId: 'device-1',
    updatedAt: 1700000000000,
    courses: [],
    slots: [],
    photos: [],
  };

  test('serializeManifest and parseManifest round-trip cleanly', () => {
    const json = serializeManifest(sampleManifest);
    expect(parseManifest(json)).toEqual(sampleManifest);
  });

  test('parseManifest rejects invalid payloads', () => {
    expect(() => parseManifest('{"bad":true}')).toThrow();
    expect(() => parseManifest('not-json')).toThrow();
  });

  test('isForeignManifest detects another device', () => {
    expect(isForeignManifest(null, 'device-1')).toBe(false);
    expect(isForeignManifest(sampleManifest, 'device-1')).toBe(false);
    expect(isForeignManifest(sampleManifest, 'device-2')).toBe(true);
  });

  test('computeBackoffDelayMs grows exponentially up to maxDelayMs', () => {
    expect(computeBackoffDelayMs(0, 1000, 10000)).toBe(1000);
    expect(computeBackoffDelayMs(1, 1000, 10000)).toBe(2000);
    expect(computeBackoffDelayMs(2, 1000, 10000)).toBe(4000);
    expect(computeBackoffDelayMs(5, 1000, 10000)).toBe(10000);
  });

  test('retryWithBackoff retries transient errors with increasing delays and stops on non-retryable', async () => {
    const delays: number[] = [];
    let attempts = 0;

    const result = await retryWithBackoff(
      async () => {
        attempts += 1;
        if (attempts < 3) {
          throw new Error('transient');
        }
        return 'ok';
      },
      {
        maxAttempts: 4,
        baseDelayMs: 500,
        sleepFn: async (ms) => {
          delays.push(ms);
        },
      },
    );

    expect(result).toBe('ok');
    expect(attempts).toBe(3);
    expect(delays).toEqual([500, 1000]);

    let nonRetryAttempts = 0;
    await expect(
      retryWithBackoff(
        async () => {
          nonRetryAttempts += 1;
          throw new Error('fatal');
        },
        {
          maxAttempts: 4,
          shouldRetry: () => false,
          sleepFn: async () => {},
        },
      ),
    ).rejects.toThrow('fatal');
    expect(nonRetryAttempts).toBe(1);
  });
});
