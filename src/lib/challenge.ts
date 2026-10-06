import { addDays, differenceInCalendarDays } from 'date-fns';
import { dateKeyOf, parseDayKey } from '@/lib/format';
import { defaultColorForIndex, defaultIconForIndex } from '@/lib/task-style';
import type { Challenge, Task } from '@/types';

/** Fixed 30-day challenge length (MVP). */
export const CHALLENGE_LENGTH_DAYS = 30;

/** A challenge always has exactly three daily things. */
export const CHALLENGE_THING_COUNT = 3;

/** Default length for each generated challenge task ("Anytime", untimed plan). */
export const CHALLENGE_TASK_DURATION_MINUTES = 15;

/** Stable occurrence id — devices that generate the same day/thing agree. */
export function challengeTaskId(
  challengeId: string,
  dateKey: string,
  thingIndex: number,
): string {
  return `challenge-${challengeId}-${dateKey}-${thingIndex}`;
}

/** Build the ordinary task that represents one daily thing on one day. */
export function challengeTaskFrom(
  challenge: Challenge,
  thingIndex: number,
  dateKey: string,
  nowIso: string,
): Task {
  return {
    id: challengeTaskId(challenge.id, dateKey, thingIndex),
    title: challenge.things[thingIndex],
    category: null,
    detail: null,
    expectedDurationMinutes: CHALLENGE_TASK_DURATION_MINUTES,
    scheduledStart: null,
    scheduledDateKey: dateKey,
    habitId: null,
    challengeId: challenge.id,
    challengeThingIndex: thingIndex,
    color: defaultColorForIndex(thingIndex),
    icon: defaultIconForIndex(thingIndex),
    createdAt: nowIso,
    archived: false,
    updatedAt: nowIso,
  };
}

/** Every thing × every day from `fromDateKey` through the end of the window. */
export function challengeTasksFrom(
  challenge: Challenge,
  fromDateKey: string,
  nowIso: string,
): Task[] {
  const tasks: Task[] = [];
  for (let i = 0; i < challenge.lengthDays; i++) {
    const dateKey = challengeDayKey(challenge, i);
    if (dateKey < fromDateKey) continue;
    for (let thingIndex = 0; thingIndex < challenge.things.length; thingIndex++) {
      tasks.push(challengeTaskFrom(challenge, thingIndex, dateKey, nowIso));
    }
  }
  return tasks;
}

export const DEFAULT_CHALLENGE_TITLE = '3 Small Things You Must Complete Every Day';

/** The prompt shown above the goal field. */
export const CHALLENGE_GOAL_PROMPT = 'What do I hope to achieve in 30 days?';

/** The active (non-archived) challenge, or undefined. */
export function findActiveChallenge(
  challenges: Record<string, Challenge>,
): Challenge | undefined {
  return Object.values(challenges).find((c) => !c.archived);
}

/**
 * 0-based index of `dateKey` inside the challenge window, or null when the
 * date is before the start or past the final day.
 */
export function challengeDayIndex(challenge: Challenge, dateKey: string): number | null {
  const index = differenceInCalendarDays(parseDayKey(dateKey), parseDayKey(challenge.startDateKey));
  if (index < 0 || index >= challenge.lengthDays) return null;
  return index;
}

/** Local "yyyy-MM-dd" for a day index inside the challenge window. */
export function challengeDayKey(challenge: Challenge, index: number): string {
  return dateKeyOf(addDays(parseDayKey(challenge.startDateKey), index));
}

/** How many of the three things are ticked on a given day (0–3). */
export function challengeDayProgress(challenge: Challenge, dateKey: string): number {
  const done = challenge.days[dateKey];
  return done ? done.filter(Boolean).length : 0;
}

export function isPerfectDay(challenge: Challenge, dateKey: string): boolean {
  return challengeDayProgress(challenge, dateKey) >= CHALLENGE_THING_COUNT;
}

/** The three things lock once any day has a tick — history stays meaningful. */
export function isChallengeLocked(challenge: Challenge): boolean {
  return Object.values(challenge.days).some((day) => day.some(Boolean));
}

/** A day can be ticked (and back-filled) only inside the window and not in the future. */
export function canToggleDay(challenge: Challenge, dateKey: string, today: string): boolean {
  return challengeDayIndex(challenge, dateKey) != null && dateKey <= today;
}

export interface ChallengeStats {
  /** 1-based day of the challenge (clamped to the window). */
  dayNumber: number;
  /** Days remaining after today (0 once finished). */
  daysLeft: number;
  /** Days where all three things were done. */
  completedDays: number;
  /** Days with one or two of three done. */
  partialDays: number;
  /** Total individual ticks across the window. */
  ticks: number;
  /** Consecutive perfect days ending today (or yesterday if today is open). */
  currentStreak: number;
  bestStreak: number;
  /** True once the 30-day window has passed. */
  finished: boolean;
}

/**
 * Progress summary for the tracker header and stats row. Future days are
 * ignored (they can't be ticked), so an empty tomorrow never breaks a streak.
 */
export function challengeStats(challenge: Challenge, today: string): ChallengeStats {
  const lastKey = challengeDayKey(challenge, challenge.lengthDays - 1);
  const finished = today > lastKey;
  const todayIndex = challengeDayIndex(challenge, today);
  const lastIndex = todayIndex ?? (finished ? challenge.lengthDays - 1 : -1);

  let completedDays = 0;
  let partialDays = 0;
  let ticks = 0;
  let bestStreak = 0;
  let run = 0;

  for (let i = 0; i <= lastIndex; i++) {
    const progress = challengeDayProgress(challenge, challengeDayKey(challenge, i));
    ticks += progress;
    if (progress >= CHALLENGE_THING_COUNT) {
      completedDays += 1;
      run += 1;
      bestStreak = Math.max(bestStreak, run);
    } else {
      if (progress > 0) partialDays += 1;
      run = 0;
    }
  }

  // Current streak: walk back from today (or yesterday when today is still
  // open) while each day is perfect.
  let cursor = todayIndex ?? (finished ? challenge.lengthDays - 1 : -1);
  if (
    cursor >= 0 &&
    challengeDayProgress(challenge, challengeDayKey(challenge, cursor)) < CHALLENGE_THING_COUNT
  ) {
    cursor -= 1;
  }
  let currentStreak = 0;
  while (
    cursor >= 0 &&
    challengeDayProgress(challenge, challengeDayKey(challenge, cursor)) >= CHALLENGE_THING_COUNT
  ) {
    currentStreak += 1;
    cursor -= 1;
  }

  const dayNumber =
    todayIndex != null ? todayIndex + 1 : finished ? challenge.lengthDays : 1;
  const daysLeft =
    todayIndex != null
      ? challenge.lengthDays - (todayIndex + 1)
      : finished
        ? 0
        : challenge.lengthDays;

  return {
    dayNumber,
    daysLeft,
    completedDays,
    partialDays,
    ticks,
    currentStreak,
    bestStreak,
    finished,
  };
}
