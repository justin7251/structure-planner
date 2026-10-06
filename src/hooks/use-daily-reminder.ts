'use client';

import { useEffect } from 'react';
import { dateKeyOf, todayKey, tomorrowKey } from '@/lib/format';
import { notifications } from '@/lib/notifications';
import { useAppStore } from '@/store/use-app-store';

/** Local hour the end-of-day check-in fires (8pm). */
const REMINDER_HOUR = 20;

/** Device-local markers — never synced. */
const LAST_CHECKED_KEY = 'structure-planner-daily-reminder';
const LAST_EVENING_KEY = 'structure-planner-daily-reminder-evening';

function readMarker(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeMarker(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage can be unavailable (private mode) — the nudge still fires,
    // it just may repeat on the next mount.
  }
}

function yesterdayKey(): string {
  return dateKeyOf(new Date(Date.now() - 86_400_000));
}

/** Milliseconds until the next local occurrence of REMINDER_HOUR. */
function msUntilReminder(now: Date): number {
  const next = new Date(now);
  next.setHours(REMINDER_HOUR, 0, 0, 0);
  if (next.getTime() <= now.getTime()) next.setDate(next.getDate() + 1);
  return next.getTime() - now.getTime();
}

type Gap = { noLog: boolean; noPlan: boolean };

/**
 * True once the user has data from an earlier day. A brand-new install has
 * no "yesterday" to catch up on, so the morning path must never nag it.
 */
function hasPriorDay(): boolean {
  const { tasks, logs, profile } = useAppStore.getState();
  const today = todayKey();
  return (
    dateKeyOf(profile.createdAt) < today ||
    Object.values(logs).some((l) => !!l.dateKey && l.dateKey < today) ||
    Object.values(tasks).some((t) => dateKeyOf(t.createdAt) < today)
  );
}

/** Evening check: today's log and tomorrow's plan. */
function eveningGaps(): Gap {
  const { tasks, logs } = useAppStore.getState();
  const today = todayKey();
  const tomorrow = tomorrowKey();

  const noLog = !Object.values(logs).some((l) => l.dateKey === today);
  const noPlan = !Object.values(tasks).some(
    (t) => !t.archived && t.scheduledDateKey === tomorrow,
  );

  return { noLog, noPlan };
}

/**
 * Morning catch-up: the day that just ended (yesterday's log) and the day
 * ahead (today's plan). Undated tasks recur daily, so — matching the Today
 * view — they count as today's plan.
 */
function morningGaps(): Gap {
  const { tasks, logs } = useAppStore.getState();
  const yesterday = yesterdayKey();
  const today = todayKey();

  const noLog = !Object.values(logs).some((l) => l.dateKey === yesterday);
  const noPlan = !Object.values(tasks).some(
    (t) => !t.archived && !t.inboxed && (!t.scheduledDateKey || t.scheduledDateKey === today),
  );

  return { noLog, noPlan };
}

type ReminderCopy = { title: string; body: string };
type GapKind = 'both' | 'plan' | 'log';

/**
 * A small pool per situation so the nudge doesn't read the same every day.
 * Rotated deterministically by local date: stable within a day, different
 * the next.
 */
const EVENING_COPY: Record<GapKind, readonly ReminderCopy[]> = {
  both: [
    {
      title: 'You haven’t planned for tomorrow',
      body: 'What have you done today? Log your work and set up tomorrow in a minute.',
    },
    {
      title: 'A quick end-of-day check-in',
      body: 'You haven’t logged today’s work or planned tomorrow — two minutes now saves the morning scramble.',
    },
    {
      title: 'Before you close the day',
      body: 'What got done today? Capture it, then sketch out tomorrow while it’s fresh.',
    },
    {
      title: 'Today’s unwritten, tomorrow’s unplanned',
      body: 'Take a minute to log what you did and choose what tomorrow should hold.',
    },
  ],
  plan: [
    {
      title: 'Plan tomorrow?',
      body: 'You haven’t planned for tomorrow yet — a minute now makes the morning easier.',
    },
    {
      title: 'Tomorrow could use a plan',
      body: 'Nothing scheduled yet. Pick one or two things that would make tomorrow count.',
    },
    {
      title: 'Set tomorrow up tonight',
      body: 'Five minutes now, a calmer morning later. What’s the plan?',
    },
  ],
  log: [
    {
      title: 'What have you done today?',
      body: 'You haven’t logged any work today — take a minute to catch up.',
    },
    {
      title: 'Today’s work is unrecorded',
      body: 'Even a quick note about what you did keeps the streak honest. Log it now?',
    },
    {
      title: 'Close the loop on today',
      body: 'You planned tomorrow, but today has no entries. Capture the work you did.',
    },
  ],
};

const MORNING_COPY: Record<GapKind, readonly ReminderCopy[]> = {
  both: [
    {
      title: 'Yesterday is unlogged, today unplanned',
      body: 'Catch up on yesterday’s work and choose what today should hold — two minutes now.',
    },
    {
      title: 'A fresh day, a clean slate',
      body: 'Yesterday has no entries and today has no plan. Log it, then pick one or two things that matter.',
    },
    {
      title: 'Before the day runs away',
      body: 'Capture yesterday’s work, then sketch out what today should hold while it’s still yours.',
    },
  ],
  plan: [
    {
      title: 'Today has no plan yet',
      body: 'Nothing is scheduled for today — pick one or two things that would make it count.',
    },
    {
      title: 'Set the day up',
      body: 'Five minutes now, a calmer day ahead. What’s the plan for today?',
    },
    {
      title: 'Today could use a plan',
      body: 'No tasks scheduled yet. Choose what today should hold.',
    },
  ],
  log: [
    {
      title: 'Log yesterday’s work?',
      body: 'Yesterday has no entries — take a minute to catch up while it’s fresh.',
    },
    {
      title: 'Yesterday’s work is unrecorded',
      body: 'Even a quick note keeps the streak honest. Log what you did.',
    },
    {
      title: 'Close the loop on yesterday',
      body: 'You planned today, but yesterday has no entries. Capture the work you did.',
    },
  ],
};

/** Pick a copy variant by local day — same message all day, new one tomorrow. */
function copyForDay(pool: readonly ReminderCopy[]): ReminderCopy {
  const now = new Date();
  const day = Math.floor(
    Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000,
  );
  return pool[day % pool.length];
}

/** Fire the right nudge for whatever is missing. No-op when the day is complete. */
function notifyIfNeeded(kind: 'evening' | 'morning') {
  const gap = kind === 'evening' ? eveningGaps() : morningGaps();
  if (!gap.noLog && !gap.noPlan) return;

  const pools = kind === 'evening' ? EVENING_COPY : MORNING_COPY;
  const pool = gap.noLog && gap.noPlan ? pools.both : gap.noPlan ? pools.plan : pools.log;
  const { title, body } = copyForDay(pool);
  notifications.notify(title, body, { tag: `daily-reminder-${todayKey()}` });
}

/**
 * Daily check-in.
 *
 * Evening (8pm): nudge when today has no logged work and/or tomorrow has no
 * plan. Web scheduling is `setTimeout`-only, so the nudge is lost if the tab
 * (or installed PWA) isn't alive at 8pm. The next app open before 8pm now
 * catches up that missed evening against the day that just ended — yesterday's
 * log and today's plan — instead of waiting for the next evening.
 *
 * Both paths are date-stamped in localStorage so one day never produces more
 * than one nudge. An evening the user actually used takes precedence: a
 * morning catch-up is skipped when the previous evening was handled.
 */
export function useDailyReminder() {
  const enabled = useAppStore((s) => s.profile.settings.notificationsEnabled && s.profile.settings.notificationPreferences?.checkin !== false);

  useEffect(() => {
    if (!enabled) return;

    let timer: ReturnType<typeof setTimeout> | undefined;

    const runCheck = () => {
      const today = todayKey();
      if (readMarker(LAST_CHECKED_KEY) === today) return;

      // Evening: the normal check-in for today and tomorrow.
      if (new Date().getHours() >= REMINDER_HOUR) {
        notifyIfNeeded('evening');
        writeMarker(LAST_EVENING_KEY, today);
        writeMarker(LAST_CHECKED_KEY, today);
        return;
      }

      // Before 8pm: catch up the previous evening — but only if it was
      // actually missed, the user isn't brand new, and we haven't already
      // caught up today.
      if (readMarker(LAST_EVENING_KEY) === yesterdayKey()) return;
      if (!hasPriorDay()) return;
      notifyIfNeeded('morning');
      writeMarker(LAST_CHECKED_KEY, today);
    };

    const schedule = () => {
      timer = setTimeout(() => {
        // A suspended tab can wake hours later (even the next morning) —
        // runCheck decides whether the day still needs its nudge.
        runCheck();
        schedule();
      }, msUntilReminder(new Date()));
    };

    // Catch-up: opening before 8pm catches up a missed evening; opening
    // after 8pm is the normal evening check.
    runCheck();
    schedule();

    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [enabled]);
}
