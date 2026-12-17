export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Sunday .. 6 = Saturday

export const WEEKDAY_NAMES: readonly string[] = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export const WEEKDAY_SHORT: readonly string[] = [
  'Sun',
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
];

export interface Course {
  id: string;
  name: string;
  code: string | null;
  teacher: string | null;
  color: string;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface Slot {
  id: string;
  courseId: string;
  weekday: Weekday;
  startMin: number;
  endMin: number;
}

export type PhotoSource = 'camera' | 'import';
export type BackupState = 'pending' | 'uploaded' | 'error';

export interface Photo {
  id: string;
  courseId: string | null;
  fileName: string;
  contentHash: string;
  capturedAt: number | null;
  lectureDate: string | null;
  source: PhotoSource;
  width: number | null;
  height: number | null;
  bytes: number | null;
  deletedAt: number | null;
  driveFileId: string | null;
  backupState: BackupState;
  createdAt: number;
  updatedAt: number;
}
