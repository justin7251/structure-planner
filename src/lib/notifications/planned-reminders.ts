import type { Log, Task } from '../../types/index.ts';

export const REMINDER_OPTIONS = [
  { key: 'soon', label: 'Upcoming tasks', description: 'A heads-up 10 minutes before a scheduled task.' },
  { key: 'start', label: 'Time to start', description: 'A reminder when a planned task should begin.' },
  { key: 'finish', label: 'Completion follow-ups', description: 'Ask whether you finished, 15 minutes after the planned end.' },
  { key: 'checkin', label: 'Daily check-ins', description: 'Review unfinished work at noon, 5pm and 8pm, plus planning reminders.' },
  { key: 'overtime', label: 'Timer alerts', description: 'A check-in after 30 minutes of active time and alerts when you go over your estimate.' },
] as const;
export type ReminderKind = typeof REMINDER_OPTIONS[number]['key'];
export type ReminderPreferences = Partial<Record<ReminderKind, boolean>>;
export function normalizeReminderPreferences(value: unknown): ReminderPreferences {
  if (!value || typeof value !== 'object') return {};
  return Object.fromEntries(REMINDER_OPTIONS.flatMap(({ key }) => {
    const enabled = (value as Record<string, unknown>)[key];
    return typeof enabled === 'boolean' ? [[key, enabled]] : [];
  }));
}
export interface PlannedReminder { id: string; title: string; body: string }

/** Use local calendar days and only the latest relevant stage on app wake. */
export function plannedReminders(
  tasks: Record<string, Task>, logs: Record<string, Log>, now: Date,
  activeTaskId?: string, preferences: ReminderPreferences = {},
): PlannedReminder[] {
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const minute = now.getHours() * 60 + now.getMinutes();
  const completed = new Set(Object.values(logs).filter((log) => log.status === 'completed').map((log) => log.taskId));
  const started = new Set(Object.values(logs).filter((log) => log.dateKey === day && log.startedAt).map((log) => log.taskId));
  const remaining = Object.values(tasks).filter((task) => !task.archived && !task.inboxed &&
    !completed.has(task.id) && (task.scheduledDateKey === day || (!task.scheduledDateKey &&
      new Date(task.createdAt).toDateString() === now.toDateString())));
  const reminders: PlannedReminder[] = [];
  for (const task of remaining) {
    if (!task.scheduledStart || task.id === activeTaskId) continue;
    const match = /^(\d{2}):(\d{2})$/.exec(task.scheduledStart);
    if (!match || +match[1] > 23 || +match[2] > 59) continue;
    const start = +match[1] * 60 + +match[2];
    const finish = start + Math.max(0, task.expectedDurationMinutes || 0) + 15;
    const prefix = `${day}:${task.id}:${task.scheduledStart}`;
    if (minute >= finish) {
      if (preferences.finish !== false) reminders.push({ id: `${prefix}:finish`, title: `Did you finish ${task.title}?`,
        body: 'Your planned time has passed. Mark it done, log your progress, or choose another time.' });
    } else if (minute >= start && !started.has(task.id)) {
      if (preferences.start !== false) reminders.push({ id: `${prefix}:start`, title: `Time for ${task.title}`,
        body: 'Ready to start the job you planned? Open your plan to start or reschedule.' });
    } else if (minute >= start - 10 && minute < start && !started.has(task.id)) {
      if (preferences.soon !== false) reminders.push({ id: `${prefix}:soon`, title: `Starting soon: ${task.title}`,
        body: `Planned for ${task.scheduledStart}. Open your plan when you are ready.` });
    }
  }
  const hour = now.getHours();
  const slot = hour >= 20 ? 20 : hour >= 17 ? 17 : hour >= 12 ? 12 : null;
  const reviewable = remaining.filter((task) => task.id !== activeTaskId &&
    (!task.scheduledStart || task.scheduledStart <= `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`));
  if (slot && reviewable.length && preferences.checkin !== false) reminders.unshift({ id: `${day}:review:${slot}`,
    title: 'Have you done the work you planned?',
    body: `${reviewable.length} planned ${reviewable.length === 1 ? 'task is' : 'tasks are'} still open: ${reviewable.slice(0, 3).map((task) => task.title).join(', ')}. Mark finished work done or adjust your plan.` });
  return reminders;
}
