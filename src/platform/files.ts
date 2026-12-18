import * as Crypto from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

const PHOTOS_DIR_NAME = 'photos';
const MAX_LONG_EDGE_PX = 2560;
const JPEG_QUALITY = 0.8;
const MIN_FREE_BYTES_FOR_PHOTO = 5 * 1024 * 1024; // 5 MB safety buffer

export class StorageFullError extends Error {
  constructor() {
    super('Not enough storage space on this phone to save the photo. Free up space and try again.');
    this.name = 'StorageFullError';
  }
}

function isLowStorageError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return msg.includes('enospc') || msg.includes('no space') || msg.includes('disk full');
}

function assertEnoughStorageSpace(): void {
  try {
    const free = Paths.availableDiskSpace;
    if (typeof free === 'number' && free >= 0 && free < MIN_FREE_BYTES_FOR_PHOTO) {
      throw new StorageFullError();
    }
  } catch (err) {
    if (err instanceof StorageFullError) throw err;
  }
}

export interface StorageStats {
  totalBytes: number;
  fileCount: number;
  freeBytes: number | null;
}

export function getPhotosStorageStats(): StorageStats {
  const dir = getPhotosDirectory();
  let totalBytes = 0;
  let fileCount = 0;
  for (const entry of dir.list()) {
    if (entry instanceof File) {
      fileCount += 1;
      totalBytes += entry.size ?? 0;
    }
  }
  let freeBytes: number | null = null;
  try {
    if (typeof Paths.availableDiskSpace === 'number') {
      freeBytes = Paths.availableDiskSpace;
    }
  } catch {
    freeBytes = null;
  }
  return { totalBytes, fileCount, freeBytes };
}

export interface SavedPhotoFile {
  fileName: string;
  contentHash: string;
  width: number;
  height: number;
  bytes: number | null;
}

export function getPhotosDirectory(): Directory {
  const dir = new Directory(Paths.document, PHOTOS_DIR_NAME);
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return dir;
}

export function getPhotoFileUri(fileName: string): string {
  return new File(getPhotosDirectory(), fileName).uri;
}

export async function hashFileBytes(uri: string): Promise<string> {
  const file = new File(uri);
  const bytes = await file.bytes();
  const digestBuffer = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes);
  const hashArray = Array.from(new Uint8Array(digestBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Hashes the source file, resizes the long edge to at most 2560 px,
 * saves as JPEG (~0.8 quality), and moves it to Paths.document/photos/<photoId>.jpg.
 */
export async function processAndSaveBoardPhoto(
  sourceUri: string,
  photoId: string,
  sourceWidth?: number,
  sourceHeight?: number,
): Promise<SavedPhotoFile> {
  assertEnoughStorageSpace();
  const contentHash = await hashFileBytes(sourceUri);

  let tempUriToClean: string | null = null;
  try {
    let context = ImageManipulator.manipulate(sourceUri);
    let targetRef = await context.renderAsync();

    const w = sourceWidth ?? targetRef.width;
    const h = sourceHeight ?? targetRef.height;

    if (Math.max(w, h) > MAX_LONG_EDGE_PX) {
      context = ImageManipulator.manipulate(sourceUri);
      if (w >= h) {
        context.resize({ width: MAX_LONG_EDGE_PX });
      } else {
        context.resize({ height: MAX_LONG_EDGE_PX });
      }
      targetRef = await context.renderAsync();
    }

    const saved = await targetRef.saveAsync({
      format: SaveFormat.JPEG,
      compress: JPEG_QUALITY,
    });
    tempUriToClean = saved.uri;

    const fileName = `${photoId}.jpg`;
    const destFile = new File(getPhotosDirectory(), fileName);
    const tempFile = new File(saved.uri);

    if (destFile.exists) {
      destFile.delete();
    }
    tempFile.move(destFile);
    tempUriToClean = null;

    return {
      fileName,
      contentHash,
      width: saved.width,
      height: saved.height,
      bytes: destFile.size ?? null,
    };
  } catch (err) {
    if (tempUriToClean) {
      try {
        const leftover = new File(tempUriToClean);
        if (leftover.exists) leftover.delete();
      } catch {
        // Ignore cleanup failure
      }
    }
    if (err instanceof StorageFullError || isLowStorageError(err)) {
      throw new StorageFullError();
    }
    throw err;
  }
}

export async function rotateSavedPhoto(
  fileName: string,
  degrees: number = 90,
): Promise<{ width: number; height: number; bytes: number | null }> {
  const file = new File(getPhotosDirectory(), fileName);
  const rendered = await ImageManipulator.manipulate(file.uri).rotate(degrees).renderAsync();
  const saved = await rendered.saveAsync({
    format: SaveFormat.JPEG,
    compress: 0.85,
  });

  const tempFile = new File(saved.uri);
  if (file.exists) {
    file.delete();
  }
  tempFile.move(file);

  return {
    width: saved.width,
    height: saved.height,
    bytes: file.size ?? null,
  };
}

export function deletePhotoFile(fileName: string): void {
  try {
    const file = new File(getPhotosDirectory(), fileName);
    if (file.exists) {
      file.delete();
    }
  } catch (err) {
    console.warn(`Failed to delete photo file ${fileName}:`, err);
  }
}

export function cleanupTempCacheFiles(): void {
  try {
    const cacheDirs = ['Camera', 'ImageManipulator', 'ImagePicker'];
    for (const name of cacheDirs) {
      const dir = new Directory(Paths.cache, name);
      if (dir.exists) {
        for (const entry of dir.list()) {
          if (entry instanceof File) {
            entry.delete();
          }
        }
      }
    }
  } catch (err) {
    console.warn('Temp cache cleanup warning:', err);
  }
}

export function findMissingPhotoFiles(fileNames: readonly string[]): string[] {
  const dir = getPhotosDirectory();
  const missing: string[] = [];
  for (const name of fileNames) {
    const file = new File(dir, name);
    if (!file.exists) {
      missing.push(name);
    }
  }
  return missing;
}

/**
 * Downscales a saved photo and returns its base64 JPEG string for PDF export.
 * Cleans up the temporary resized cache file immediately.
 */
export async function readPhotoAsDownscaledBase64(
  fileName: string,
  maxWidth: number = 1240,
): Promise<string> {
  const file = new File(getPhotosDirectory(), fileName);
  const rendered = await ImageManipulator.manipulate(file.uri)
    .resize({ width: maxWidth })
    .renderAsync();
  const saved = await rendered.saveAsync({
    format: SaveFormat.JPEG,
    compress: 0.72,
    base64: true,
  });

  try {
    const temp = new File(saved.uri);
    if (temp.exists) {
      temp.delete();
    }
  } catch {
    // Best-effort temp cleanup
  }

  if (!saved.base64) {
    throw new Error(`Could not encode ${fileName} for PDF export.`);
  }
  return saved.base64;
}
