import { fileFor, findOverlappingSlot } from '../filing';
import { Slot } from '../types';

function makeLocalDate(weekday: number, hour: number, minute: number): Date {
  // 2026-12-13 is a Sunday (weekday 0)
  const day = 13 + weekday;
  return new Date(2026, 11, day, hour, minute, 0, 0);
}

describe('fileFor', () => {
  const slots: Slot[] = [
    { id: 's1', courseId: 'course-math', weekday: 1, startMin: 9 * 60, endMin: 10 * 60 }, // Mon 09:00-10:00
    { id: 's2', courseId: 'course-cs', weekday: 1, startMin: 10 * 60, endMin: 11 * 60 }, // Mon 10:00-11:00 (back-to-back)
    { id: 's3', courseId: 'course-lab', weekday: 1, startMin: 11 * 60 + 15, endMin: 12 * 60 + 15 }, // Mon 11:15-12:15
    { id: 's-late-mon', courseId: 'course-late', weekday: 1, startMin: 23 * 60 + 55, endMin: 24 * 60 }, // Mon 23:55-24:00
    { id: 's-early-wed', courseId: 'course-early', weekday: 3, startMin: 5, endMin: 60 }, // Wed 00:05-01:00
  ];

  test('matches inside a slot', () => {
    expect(fileFor(makeLocalDate(1, 9, 30), slots)).toBe('course-math');
  });

  test('matches 10 minutes before start and 10 minutes after end', () => {
    expect(fileFor(makeLocalDate(1, 8, 50), slots)).toBe('course-math');
    expect(fileFor(makeLocalDate(1, 12, 25), slots)).toBe('course-lab');
  });

  test('returns null outside 10-minute margin', () => {
    expect(fileFor(makeLocalDate(1, 8, 49), slots)).toBeNull();
    expect(fileFor(makeLocalDate(1, 12, 26), slots)).toBeNull();
    expect(fileFor(makeLocalDate(4, 9, 30), slots)).toBeNull();
  });

  test('handles back-to-back classes cleanly', () => {
    expect(fileFor(makeLocalDate(1, 9, 59), slots)).toBe('course-math');
    expect(fileFor(makeLocalDate(1, 10, 0), slots)).toBe('course-cs');
    expect(fileFor(makeLocalDate(1, 10, 5), slots)).toBe('course-cs');
  });

  test('actual time range wins over margin', () => {
    // 10:55 is inside course-cs [10:00, 11:00) AND within 10-min margin of course-lab (11:15 - 10 = 11:05 -> no, use 11:05? 11:05 is margin of cs AND margin of lab)
    // At 10:55, only cs; let's test a 5-min gap where 10:58 is inside cs and within 10 min of 11:05:
    const tightSlots: Slot[] = [
      { id: 'a', courseId: 'c1', weekday: 2, startMin: 9 * 60, endMin: 10 * 60 },
      { id: 'b', courseId: 'c2', weekday: 2, startMin: 10 * 60 + 5, endMin: 11 * 60 },
    ];
    // 09:58 is inside c1 AND 7 min before c2
    expect(fileFor(makeLocalDate(2, 9, 58), tightSlots)).toBe('c1');
    // 10:06 is inside c2 AND 6 min after c1
    expect(fileFor(makeLocalDate(2, 10, 6), tightSlots)).toBe('c2');
  });

  test('nearest boundary wins in gap, tie goes to earlier class', () => {
    const gapSlots: Slot[] = [
      { id: 'a', courseId: 'c1', weekday: 2, startMin: 9 * 60, endMin: 10 * 60 },
      { id: 'b', courseId: 'c2', weekday: 2, startMin: 10 * 60 + 10, endMin: 11 * 60 },
    ];
    // 10:03 -> 3 min after c1 vs 7 min before c2 -> c1
    expect(fileFor(makeLocalDate(2, 10, 3), gapSlots)).toBe('c1');
    // 10:07 -> 7 min after c1 vs 3 min before c2 -> c2
    expect(fileFor(makeLocalDate(2, 10, 7), gapSlots)).toBe('c2');
    // 10:05 -> 5 min after c1 vs 5 min before c2 -> tie -> earlier class c1
    expect(fileFor(makeLocalDate(2, 10, 5), gapSlots)).toBe('c1');
  });

  test('handles midnight margins across adjacent weekdays', () => {
    // Tuesday 00:04 is within 10 min after Monday 23:55-24:00
    expect(fileFor(makeLocalDate(2, 0, 4), slots)).toBe('course-late');
    // Tuesday 23:56 is within 10 min before Wednesday 00:05-01:00
    expect(fileFor(makeLocalDate(2, 23, 56), slots)).toBe('course-early');
  });
});

describe('findOverlappingSlot', () => {
  const existing: Slot[] = [
    { id: 's1', courseId: 'c1', weekday: 1, startMin: 9 * 60, endMin: 10 * 60 },
  ];

  test('detects overlapping slot on same weekday', () => {
    const clash = findOverlappingSlot(
      { weekday: 1, startMin: 9 * 60 + 30, endMin: 10 * 60 + 30 },
      existing,
    );
    expect(clash?.id).toBe('s1');
  });

  test('allows back-to-back slots and different weekdays', () => {
    expect(
      findOverlappingSlot({ weekday: 1, startMin: 10 * 60, endMin: 11 * 60 }, existing),
    ).toBeNull();
    expect(
      findOverlappingSlot({ weekday: 2, startMin: 9 * 60, endMin: 10 * 60 }, existing),
    ).toBeNull();
  });

  test('ignores same slot id when editing', () => {
    expect(
      findOverlappingSlot({ id: 's1', weekday: 1, startMin: 9 * 60, endMin: 10 * 60 }, existing),
    ).toBeNull();
  });
});
