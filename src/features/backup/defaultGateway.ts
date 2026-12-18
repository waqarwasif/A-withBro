import * as Network from 'expo-network';
import { getGoogleAccessToken } from '../../platform/auth';
import {
  deleteDriveFile,
  downloadManifest,
  downloadPhotoFromDrive,
  findManifestFileId,
  findOrCreateAppFolder,
  findOrCreatePhotosFolder,
  uploadManifestResumable,
  uploadPhotoResumable,
} from '../../platform/drive';
import { findMissingPhotoFiles, getPhotoFileUri } from '../../platform/files';
import type { BackupGateway } from './backupService';

export const defaultBackupGateway: BackupGateway = {
  async getNetworkState() {
    const state = await Network.getNetworkStateAsync();
    const isConnected = Boolean(state.isConnected) && state.isInternetReachable !== false;
    const isWifi = state.type === Network.NetworkStateType.WIFI;
    return { isConnected, isWifi };
  },
  getAccessToken: getGoogleAccessToken,
  findOrCreateAppFolder,
  findOrCreatePhotosFolder,
  findManifestFileId,
  downloadManifest,
  uploadManifestResumable,
  uploadPhotoResumable,
  downloadPhotoFromDrive,
  deleteDriveFile,
  getPhotoFileUri,
  findMissingPhotoFiles,
};
