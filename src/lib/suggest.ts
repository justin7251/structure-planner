import { parseTimeOfDay, planDayLabel } from '@/lib/format';
import type { Log, Task } from '@/types';

/** Treat the working day as ending at 22:00 for "time available" copy. */
const DAY_END_MINUTES = 22 * 60;

export interface NextSuggestion {
  task: Task;
  /** Short, non-technical reason this task was chosen. */
  reason: string;
  /** Minutes free before the next scheduled block (or the end of the day). */
  availableMinutes: number;
}

/** A completed log means the task was done; tasks are one-off plans. */
function completedTaskIds(logs: Record<string, Log>): Set<string> {
  const done = new Set<string>();
  for (const log of Object.values(logs)) {
    if (log.status === 'completed') done.add(log.taskId);
  }
  return done;
}

/**
 * Where a task sits in the "what should I do next" order. Lower is more
 * urgent: carried-over work, then today's timed blocks, today's anytime
 * work, undated "any day" tasks, then the Inbox. Future plans and missed
 * habit/challenge days never rank.
 */
function priority(task: Task, today: string): { group: number; start: number } | null {
  const start = parseTimeOfDay(task.scheduledStart) ?? 99 * 3600;
  if (task.inboxed) return { group: 4, start };
  if (!task.scheduledDateKey) return { group: 3, start };
  if (task.scheduledDateKey < today) {
    // A missed habit or challenge day is daily practice, not backlog.
    if (task.habitId || task.challengeId) return null;
    return { group: 0, start };
  }
  if (task.scheduledDateKey === today) {
    return task.scheduledStart ? { group: 1, start } : { group: 2, start };
  }
  return null;
}

function reasonFor(task: Task, today: string, nowMinutes: number): string {
  if (task.inboxed) return 'From your Inbox';
  if (!task.scheduledDateKey) return 'On your list';
  if (task.scheduledDateKey < today) return `Carried over from ${planDayLabel(task.scheduledDateKey)}`;
  if (task.scheduledStart) {
    const start = parseTimeOfDay(task.scheduledStart);
    const startMinutes = start == null ? null : Math.floor(start / 60);
    return startMinutes != null && startMinutes <= nowMinutes
      ? `Was scheduled for ${task.scheduledStart}`
      : `Starts at ${task.scheduledStart}`;
  }
  return 'Planned for today';
}

/**
 * Minutes free before the next scheduled block. A suggested timed task counts
 * as that next block, so the copy and the number agree.
 */
function availableMinutes(
  now: Date,
  tasks: Task[],
  today: string,
  done: Set<string>,
): number {
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  let nextStart = Number.POSITIVE_INFINITY;
  for (const task of tasks) {
    if (task.archived || task.inboxed) continue;
    if (done.has(task.id)) continue;
    if (task.scheduledDateKey !== today) continue;
    const start = parseTimeOfDay(task.scheduledStart);
    if (start == null) continue;
    const startMinutes = Math.floor(start / 60);
    if (startMinutes > nowMinutes) nextStart = Math.min(nextStart, startMinutes);
  }
  const end = Number.isFinite(nextStart) ? nextStart : Math.max(nowMinutes + 30, DAY_END_MINUTES);
  return Math.max(0, end - nowMinutes);
}

/**
 * Suggest the single best next task. Advisory only: the card can be ignored
 * and every task stays reachable from the plan. Returns null while a timer
 * runs, when there is nothing unfinished, or when only future plans exist.
 */
export function suggestNextTask({
  tasks,
  logs,
  now,
}: {
  tasks: Task[];
  logs: Record<string, Log>;
  now: Date;
}): NextSuggestion | null {
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const done = completedTaskIds(logs);
  const candidates = tasks
    .filter((t) => !t.archived && !done.has(t.id))
    .map((task) => ({ task, rank: priority(task, today) }))
    .filter((c): c is { task: Task; rank: { group: number; start: number } } => c.rank != null)
    .sort(
      (a, b) =>
        a.rank.group - b.rank.group ||
        a.rank.start - b.rank.start ||
        a.task.createdAt.localeCompare(b.task.createdAt),
    );

  if (candidates.length === 0) return null;

  // Prefer something that fits the free slot; if nothing fits, take the
  // highest-priority task anyway so the user still gets a direction.
  const free = availableMinutes(now, tasks, today, done);
  const fitting =
    free >= 15
      ? candidates.find((c) => c.task.expectedDurationMinutes <= free)
      : undefined;
  const chosen = (fitting ?? candidates[0]).task;

  return {
    task: chosen,
    reason: reasonFor(chosen, today, nowMinutes),
    availableMinutes: free,
  };
}
