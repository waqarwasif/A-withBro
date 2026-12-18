import { File } from 'expo-file-system';
import {
  BackupManifest,
  DriveApiError,
  parseManifest,
  serializeManifest,
} from '../domain/backup';
import { getPhotosDirectory } from './files';

const DRIVE_FILES_URL = 'https://www.googleapis.com/upload/drive/v3/files'.replace('/upload', '');
const DRIVE_UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files';

export const APP_FOLDER_NAME = 'A+withbro';
export const PHOTOS_FOLDER_NAME = 'photos';
export const MANIFEST_FILE_NAME = 'manifest.json';

export { DriveApiError };

async function parseDriveError(res: Response): Promise<DriveApiError> {
  let message = `Google Drive error (${res.status})`;
  let reason: string | undefined;
  try {
    const json = (await res.json()) as {
      error?: { message?: string; errors?: { reason?: string }[] };
    };
    if (json.error?.message) {
      message = json.error.message;
    }
    reason = json.error?.errors?.[0]?.reason;
  } catch {
    // Ignore non-JSON error bodies
  }
  return new DriveApiError(message, res.status, reason);
}

async function findFileInFolder(
  accessToken: string,
  name: string,
  parentId?: string,
  mimeType?: string,
): Promise<string | null> {
  const clauses = [`name = '${name.replace(/'/g, "\\'")}'`, 'trashed = false'];
  if (parentId) {
    clauses.push(`'${parentId}' in parents`);
  }
  if (mimeType) {
    clauses.push(`mimeType = '${mimeType}'`);
  }
  const q = encodeURIComponent(clauses.join(' and '));
  const res = await fetch(`${DRIVE_FILES_URL}?q=${q}&fields=files(id,name)&spaces=drive`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw await parseDriveError(res);
  }
  const data = (await res.json()) as { files?: { id: string }[] };
  return data.files?.[0]?.id ?? null;
}

async function createFolder(
  accessToken: string,
  name: string,
  parentId?: string,
): Promise<string> {
  const body: Record<string, unknown> = {
    name,
    mimeType: 'application/vnd.google-apps.folder',
  };
  if (parentId) {
    body.parents = [parentId];
  }
  const res = await fetch(`${DRIVE_FILES_URL}?fields=id`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw await parseDriveError(res);
  }
  const data = (await res.json()) as { id: string };
  return data.id;
}

export async function findOrCreateAppFolder(accessToken: string): Promise<string> {
  const existing = await findFileInFolder(
    accessToken,
    APP_FOLDER_NAME,
    undefined,
    'application/vnd.google-apps.folder',
  );
  if (existing) return existing;
  return createFolder(accessToken, APP_FOLDER_NAME);
}

export async function findOrCreatePhotosFolder(
  accessToken: string,
  appFolderId: string,
): Promise<string> {
  const existing = await findFileInFolder(
    accessToken,
    PHOTOS_FOLDER_NAME,
    appFolderId,
    'application/vnd.google-apps.folder',
  );
  if (existing) return existing;
  return createFolder(accessToken, PHOTOS_FOLDER_NAME, appFolderId);
}

export async function findManifestFileId(
  accessToken: string,
  appFolderId: string,
): Promise<string | null> {
  return findFileInFolder(accessToken, MANIFEST_FILE_NAME, appFolderId);
}

export async function downloadManifest(
  accessToken: string,
  fileId: string,
): Promise<BackupManifest> {
  const res = await fetch(`${DRIVE_FILES_URL}/${fileId}?alt=media`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw await parseDriveError(res);
  }
  const text = await res.text();
  return parseManifest(text);
}

async function resumableUploadBytes(
  accessToken: string,
  metadata: Record<string, unknown>,
  contentType: string,
  bytes: Uint8Array,
  existingFileId?: string | null,
): Promise<string> {
  const url = existingFileId
    ? `${DRIVE_UPLOAD_URL}/${existingFileId}?uploadType=resumable`
    : `${DRIVE_UPLOAD_URL}?uploadType=resumable`;
  const method = existingFileId ? 'PATCH' : 'POST';

  const initRes = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': contentType,
      'X-Upload-Content-Length': String(bytes.byteLength),
    },
    body: JSON.stringify(metadata),
  });

  if (!initRes.ok) {
    throw await parseDriveError(initRes);
  }

  const sessionUri = initRes.headers.get('location') ?? initRes.headers.get('Location');
  if (!sessionUri) {
    throw new Error('Drive resumable upload did not return a session Location header.');
  }

  const total = bytes.byteLength;
  const uploadRes = await fetch(sessionUri, {
    method: 'PUT',
    headers: {
      'Content-Type': contentType,
      'Content-Length': String(total),
      'Content-Range': `bytes 0-${Math.max(0, total - 1)}/${total}`,
    },
    body: bytes as unknown as BodyInit,
  });

  if (!uploadRes.ok) {
    throw await parseDriveError(uploadRes);
  }

  const uploaded = (await uploadRes.json()) as { id: string };
  return uploaded.id;
}

export async function uploadManifestResumable(
  accessToken: string,
  appFolderId: string,
  existingFileId: string | null,
  manifest: BackupManifest,
): Promise<string> {
  const json = serializeManifest(manifest);
  const bytes = new TextEncoder().encode(json);
  const metadata = existingFileId
    ? { name: MANIFEST_FILE_NAME }
    : { name: MANIFEST_FILE_NAME, parents: [appFolderId] };
  return resumableUploadBytes(
    accessToken,
    metadata,
    'application/json',
    bytes,
    existingFileId,
  );
}

export async function checkDriveFileExists(
  accessToken: string,
  driveFileId: string,
): Promise<boolean> {
  const res = await fetch(`${DRIVE_FILES_URL}/${driveFileId}?fields=id,trashed`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 404) return false;
  if (!res.ok) {
    throw await parseDriveError(res);
  }
  const data = (await res.json()) as { id?: string; trashed?: boolean };
  return Boolean(data.id) && !data.trashed;
}

export async function uploadPhotoResumable(
  accessToken: string,
  photosFolderId: string,
  fileName: string,
  localFileUri: string,
  existingDriveFileId?: string | null,
): Promise<string> {
  if (existingDriveFileId) {
    const exists = await checkDriveFileExists(accessToken, existingDriveFileId);
    if (exists) {
      return existingDriveFileId;
    }
  }

  const file = new File(localFileUri);
  const bytes = await file.bytes();
  return resumableUploadBytes(
    accessToken,
    { name: fileName, parents: [photosFolderId] },
    'image/jpeg',
    bytes,
    null,
  );
}

export async function downloadPhotoFromDrive(
  accessToken: string,
  driveFileId: string,
  fileName: string,
): Promise<void> {
  const res = await fetch(`${DRIVE_FILES_URL}/${driveFileId}?alt=media`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw await parseDriveError(res);
  }
  const buffer = await res.arrayBuffer();
  const dest = new File(getPhotosDirectory(), fileName);
  dest.write(new Uint8Array(buffer));
}

export async function deleteDriveFile(
  accessToken: string,
  driveFileId: string,
): Promise<void> {
  const res = await fetch(`${DRIVE_FILES_URL}/${driveFileId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 404) return;
  if (!res.ok) {
    throw await parseDriveError(res);
  }
}
