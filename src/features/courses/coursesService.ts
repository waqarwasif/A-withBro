import { SQLiteDatabase } from 'expo-sqlite';
import { createExpoSqlExecutor } from '../../data/db';
import {
  createCourse,
  CreateCourseInput,
  deleteCourse,
  DeleteCoursePhotoMode,
  findUnarchiveOverlapWarnings,
  listCourses,
  updateCourse,
  UpdateCourseInput,
} from '../../data/repositories/coursesRepo';
import { SlotWithCourse } from '../../data/repositories/slotsRepo';
import { getSetting, setSetting } from '../../data/repositories/settingsRepo';
import { Course } from '../../domain/types';

const ONBOARDING_KEY = 'onboarding_completed';

export async function fetchCourses(
  db: SQLiteDatabase,
  includeArchived = false,
): Promise<Course[]> {
  return listCourses(createExpoSqlExecutor(db), { includeArchived });
}

export async function addCourse(db: SQLiteDatabase, input: CreateCourseInput): Promise<Course> {
  return createCourse(createExpoSqlExecutor(db), input);
}

export async function editCourse(
  db: SQLiteDatabase,
  id: string,
  input: UpdateCourseInput,
): Promise<Course> {
  return updateCourse(createExpoSqlExecutor(db), id, input);
}

export async function removeCourse(
  db: SQLiteDatabase,
  id: string,
  mode: DeleteCoursePhotoMode = 'move_to_unsorted',
): Promise<void> {
  return deleteCourse(createExpoSqlExecutor(db), id, mode);
}

export async function checkUnarchiveOverlaps(
  db: SQLiteDatabase,
  courseId: string,
): Promise<SlotWithCourse[]> {
  return findUnarchiveOverlapWarnings(createExpoSqlExecutor(db), courseId);
}

export async function isOnboardingCompleted(db: SQLiteDatabase): Promise<boolean> {
  const val = await getSetting(createExpoSqlExecutor(db), ONBOARDING_KEY);
  return val === '1';
}

export async function markOnboardingCompleted(db: SQLiteDatabase): Promise<void> {
  await setSetting(createExpoSqlExecutor(db), ONBOARDING_KEY, '1');
}
