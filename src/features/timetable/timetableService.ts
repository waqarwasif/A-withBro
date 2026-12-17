import { SQLiteDatabase } from 'expo-sqlite';
import { createExpoSqlExecutor } from '../../data/db';
import {
  deleteSlot,
  listSlots,
  saveSlot,
  SaveSlotInput,
  SlotWithCourse,
} from '../../data/repositories/slotsRepo';
import { Slot, Weekday } from '../../domain/types';

export async function fetchActiveSlots(db: SQLiteDatabase): Promise<SlotWithCourse[]> {
  return listSlots(createExpoSqlExecutor(db), { activeCoursesOnly: true });
}

export async function fetchTodaySlots(
  db: SQLiteDatabase,
  todayWeekday: Weekday = new Date().getDay() as Weekday,
): Promise<SlotWithCourse[]> {
  const all = await fetchActiveSlots(db);
  return all.filter((slot) => slot.weekday === todayWeekday);
}

export async function upsertSlot(db: SQLiteDatabase, input: SaveSlotInput): Promise<Slot> {
  return saveSlot(createExpoSqlExecutor(db), input);
}

export async function removeSlot(db: SQLiteDatabase, slotId: string): Promise<void> {
  return deleteSlot(createExpoSqlExecutor(db), slotId);
}
