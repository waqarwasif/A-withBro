import { Slot, Weekday } from './types';

export const FILING_MARGIN_MINUTES = 10;
const MINUTES_PER_DAY = 24 * 60;

interface CandidateMatch {
  slot: Slot;
  isActual: boolean;
  distance: number;
  absoluteStartMin: number;
}

/**
 * Pure auto-filing rule (PRD F4):
 * Assigns a photo to the slot matching its weekday and local time,
 * including a 10-minute margin before start and 10 minutes after end.
 *
 * Tie-breaking:
 * 1. Slot whose actual time range [startMin, endMin) contains the photo wins.
 * 2. Otherwise, nearest boundary wins.
 * 3. A tie goes to the earlier class.
 * 4. Returns null (Unsorted) if no slot matches.
 */
export function fileFor(localDateTime: Date, slots: readonly Slot[]): string | null {
  if (slots.length === 0) {
    return null;
  }

  const weekday = localDateTime.getDay() as Weekday;
  const minuteOfDay = localDateTime.getHours() * 60 + localDateTime.getMinutes();

  const prevWeekday = ((weekday + 6) % 7) as Weekday;
  const nextWeekday = ((weekday + 1) % 7) as Weekday;

  let best: CandidateMatch | null = null;

  for (const slot of slots) {
    let dayOffset = 0;
    let relMin = minuteOfDay;

    if (slot.weekday === weekday) {
      dayOffset = 0;
      relMin = minuteOfDay;
    } else if (slot.weekday === prevWeekday) {
      dayOffset = -1;
      relMin = minuteOfDay + MINUTES_PER_DAY;
    } else if (slot.weekday === nextWeekday) {
      dayOffset = 1;
      relMin = minuteOfDay - MINUTES_PER_DAY;
    } else {
      continue;
    }

    const windowStart = slot.startMin - FILING_MARGIN_MINUTES;
    const windowEnd = slot.endMin + FILING_MARGIN_MINUTES;

    if (relMin < windowStart || relMin > windowEnd) {
      continue;
    }

    const isActual = relMin >= slot.startMin && relMin < slot.endMin;
    const distance = isActual
      ? 0
      : relMin < slot.startMin
        ? slot.startMin - relMin
        : relMin - slot.endMin;

    const candidate: CandidateMatch = {
      slot,
      isActual,
      distance,
      absoluteStartMin: dayOffset * MINUTES_PER_DAY + slot.startMin,
    };

    if (!best || isBetterMatch(candidate, best)) {
      best = candidate;
    }
  }

  return best ? best.slot.courseId : null;
}

function isBetterMatch(a: CandidateMatch, b: CandidateMatch): boolean {
  if (a.isActual !== b.isActual) {
    return a.isActual;
  }
  if (a.distance !== b.distance) {
    return a.distance < b.distance;
  }
  return a.absoluteStartMin < b.absoluteStartMin;
}

/**
 * Checks if a candidate slot overlaps any existing slot on the same weekday.
 * Back-to-back slots (e.g. 09:00-10:00 and 10:00-11:00) do not overlap.
 */
export function findOverlappingSlot(
  candidate: { id?: string; weekday: Weekday; startMin: number; endMin: number },
  existingSlots: readonly Slot[],
): Slot | null {
  for (const slot of existingSlots) {
    if (candidate.id && slot.id === candidate.id) {
      continue;
    }
    if (slot.weekday !== candidate.weekday) {
      continue;
    }
    if (candidate.startMin < slot.endMin && slot.startMin < candidate.endMin) {
      return slot;
    }
  }
  return null;
}
