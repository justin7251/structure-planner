import type { Log, Note, Task } from '@/types';

export interface DateScope {
  start: string;
  end: string;
}

function localKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Dates are local calendar buckets, never UTC slices of timestamps. */
export function createdDay(iso: string): string | null {
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const date = new Date(iso);
  return Number.isFinite(date.getTime()) ? localKey(date) : null;
}

export function weekScope(day: string): DateScope {
  const [year, month, date] = day.split('-').map(Number);
  const start = new Date(year, month - 1, date);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  return { start: localKey(start), end: localKey(end) };
}

export function inScope(day: string, scope: DateScope): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && day >= scope.start && day <= scope.end;
}

export function logsInScope(logs: Record<string, Log>, scope: DateScope): Log[] {
  return Object.values(logs).filter((log) => inScope(log.dateKey, scope));
}

export function notesInScope(notes: Record<string, Note>, scope: DateScope): Note[] {
  return Object.values(notes).filter((note) => inScope(note.dateKey, scope))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Include the day's plan and tasks actually worked on that day. Old undated
 *  records belong to their capture day, not to every subsequent Today. */
export function tasksForDay(tasks: Record<string, Task>, logs: Record<string, Log>, day: string): Task[] {
  const worked = new Set(logsInScope(logs, { start: day, end: day }).map((log) => log.taskId));
  const logged = new Set(Object.values(logs).map((log) => log.taskId));
  return Object.values(tasks).filter((task) => {
    if (task.archived) return false;
    if (worked.has(task.id)) return true;
    if (task.inboxed) return false;
    return task.scheduledDateKey === day || (!task.scheduledDateKey && !logged.has(task.id) && createdDay(task.createdAt) === day);
  }).sort((a, b) => (a.scheduledStart ?? '99:99').localeCompare(b.scheduledStart ?? '99:99') || a.createdAt.localeCompare(b.createdAt));
}

/** Explicitly unscheduled work has its own list. Legacy undated tasks migrate
 *  here visually after their capture day; stored records are not rewritten. */
export function tasksForLater(tasks: Record<string, Task>, logs: Record<string, Log>, today: string): Task[] {
  const completed = new Set(Object.values(logs).filter((log) => log.status === 'completed').map((log) => log.taskId));
  const workedToday = new Set(logsInScope(logs, { start: today, end: today }).map((log) => log.taskId));
  const logged = new Set(Object.values(logs).map((log) => log.taskId));
  return Object.values(tasks).filter((task) => !task.archived && !completed.has(task.id) &&
    (task.inboxed || (!task.scheduledDateKey && !workedToday.has(task.id) && (createdDay(task.createdAt) !== today || logged.has(task.id)))))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
