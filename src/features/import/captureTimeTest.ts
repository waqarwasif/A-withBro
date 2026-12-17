import * as ImagePicker from 'expo-image-picker';
import { parseExifDateTime } from '../../domain/exifDate';
import { fileFor } from '../../domain/filing';
import { Slot } from '../../domain/types';
import { formatLocalDateYYYYMMDD } from '../../domain/utils';

export interface CaptureTimeProbeItem {
  uri: string;
  fileName: string | null;
  width: number;
  height: number;
  rawDateTimeOriginal: string | null;
  rawDateTime: string | null;
  rawDateTimeDigitized: string | null;
  parsedCaptureTime: Date | null;
  lectureDate: string | null;
  matchedCourseId: string | null;
  exifKeysCount: number;
}

export interface CaptureTimeProbeResult {
  canceled: boolean;
  items: CaptureTimeProbeItem[];
}

export async function pickAndInspectCaptureTimes(
  slots: readonly Slot[],
): Promise<CaptureTimeProbeResult> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    exif: true,
    allowsEditing: false,
  });

  if (result.canceled) {
    return { canceled: true, items: [] };
  }

  const items: CaptureTimeProbeItem[] = result.assets.map((asset) => {
    const exif = (asset.exif ?? {}) as Record<string, unknown>;
    const rawOriginal =
      typeof exif.DateTimeOriginal === 'string' ? exif.DateTimeOriginal : null;
    const rawDateTime = typeof exif.DateTime === 'string' ? exif.DateTime : null;
    const rawDigitized =
      typeof exif.DateTimeDigitized === 'string' ? exif.DateTimeDigitized : null;

    const parsedCaptureTime =
      parseExifDateTime(rawOriginal) ??
      parseExifDateTime(rawDigitized) ??
      parseExifDateTime(rawDateTime);

    const lectureDate = parsedCaptureTime
      ? formatLocalDateYYYYMMDD(parsedCaptureTime)
      : null;
    const matchedCourseId = parsedCaptureTime ? fileFor(parsedCaptureTime, slots) : null;

    return {
      uri: asset.uri,
      fileName: asset.fileName ?? null,
      width: asset.width,
      height: asset.height,
      rawDateTimeOriginal: rawOriginal,
      rawDateTime,
      rawDateTimeDigitized: rawDigitized,
      parsedCaptureTime,
      lectureDate,
      matchedCourseId,
      exifKeysCount: Object.keys(exif).length,
    };
  });

  return { canceled: false, items };
}
