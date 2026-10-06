import { addDays } from 'date-fns';
import { dateKeyOf, parseDayKey } from '@/lib/format';
import type { Habit, Task } from '@/types';

/** How many days ahead a habit materializes its occurrences. */
export const HABIT_HORIZON_DAYS = 21;

/** Last day key covered by the rolling horizon that starts at `fromDateKey`. */
export function habitHorizonEnd(fromDateKey: string): string {
  return dateKeyOf(addDays(parseDayKey(fromDateKey), HABIT_HORIZON_DAYS));
}

/** The local day key after `dateKey`. */
export function nextDayKey(dateKey: string): string {
  return dateKeyOf(addDays(parseDayKey(dateKey), 1));
}

/** JS weekday numbers: 0 = Sunday … 6 = Saturday. */
export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
export const WEEKDAYS = [1, 2, 3, 4, 5];

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Dedupe, sort, and clamp weekday numbers to 0–6. */
export function normalizeDaysOfWeek(days: number[]): number[] {
  return [...new Set(days)]
    .filter((day) => Number.isInteger(day) && day >= 0 && day <= 6)
    .sort((a, b) => a - b);
}

/** Human label for a repeat rule, e.g. "Every day" / "Weekdays" / "Weekly on Monday". */
export function habitRepeatLabel(days: number[]): string {
  const normalized = normalizeDaysOfWeek(days);
  if (normalized.length === 7) return 'Every day';
  if (normalized.length === 5 && WEEKDAYS.every((day) => normalized.includes(day))) {
    return 'Weekdays';
  }
  if (normalized.length === 1) return `Weekly on ${DAY_NAMES[normalized[0]]}`;
  if (normalized.length === 0) return 'Not repeating';
  return normalized.map((day) => DAY_NAMES[day]).join(', ');
}

/** Dates (local day keys) the habit should occur on, clamped to the range. */
export function habitOccurrences(
  habit: Habit,
  fromDateKey: string,
  throughDateKey: string,
): string[] {
  const from = parseDayKey(fromDateKey);
  const through = parseDayKey(throughDateKey);
  if (from > through) return [];
  const days = new Set(normalizeDaysOfWeek(habit.daysOfWeek));
  const skipped = new Set(habit.skippedDates);
  const result: string[] = [];
  for (let cursor = from; cursor <= through; cursor = addDays(cursor, 1)) {
    const key = dateKeyOf(cursor);
    if (days.has(cursor.getDay()) && !skipped.has(key)) result.push(key);
  }
  return result;
}

/** Stable occurrence id — devices that materialize the same habit/date
 *  produce the same task doc instead of syncing duplicate occurrences. */
export function habitTaskId(habitId: string, dateKey: string): string {
  return `habit-${habitId}-${dateKey}`;
}

/** Build a materialized occurrence task from a habit template. */
export function habitTaskFrom(habit: Habit, dateKey: string, nowIso: string): Task {
  return {
    id: habitTaskId(habit.id, dateKey),
    title: habit.title,
    planningMode: habit.planningMode ?? 'quick',
    priority: habit.priority ?? null,
    outcome: habit.outcome ?? null,
    steps: habit.steps?.map((step) => ({ ...step, done: false })) ?? [],
    category: habit.category,
    detail: habit.detail,
    expectedDurationMinutes: habit.expectedDurationMinutes,
    scheduledStart: habit.scheduledStart,
    scheduledDateKey: dateKey,
    habitId: habit.id,
    color: habit.color,
    icon: habit.icon,
    createdAt: nowIso,
    archived: false,
    updatedAt: nowIso,
  };
}
