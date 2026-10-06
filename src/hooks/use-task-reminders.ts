'use client';

import { useEffect } from 'react';
import { notifications } from '@/lib/notifications';
import { plannedReminders } from '@/lib/notifications/planned-reminders';
import { useAppStore } from '@/store/use-app-store';

const STORAGE_KEY = 'structure-planner-task-reminders-v2';
let memory = { day: '', sent: [] as string[] };

/** Check fresh state after edits, app wake and every 30 seconds. */
export function useTaskReminders() {
  const enabled = useAppStore((s) => s.profile.settings.notificationsEnabled);
  useEffect(() => {
    if (!enabled) return;
    const check = () => {
      const state = useAppStore.getState();
      if (!state.profile.settings.notificationsEnabled) return;
      const now = new Date();
      const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      try {
        const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
        if (stored?.day === day && Array.isArray(stored.sent)) memory = stored;
      } catch { /* Keep in-memory deduplication when storage is unavailable. */ }
      if (memory.day !== day) memory = { day, sent: [] };
      const due = plannedReminders(state.tasks, state.logs, now, state.activeTimer?.taskId,
        state.profile.settings.notificationPreferences);
      const pending = due.filter((reminder) => !memory.sent.includes(reminder.id));
      if (!pending.length) return;
      const first = pending[0];
      // Coalesce simultaneous prompts rather than replaying a stack on wake.
      notifications.notify(first.title, pending.length === 1 ? first.body :
        `${first.body} Open your plan to review the other reminders.`, { tag: `planned-work-${day}` });
      memory.sent.push(...pending.map((reminder) => reminder.id));
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(memory)); } catch { /* Optional storage. */ }
    };
    check();
    const interval = setInterval(check, 30_000);
    const unsubscribe = useAppStore.subscribe(check);
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(interval);
      unsubscribe();
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled]);
}
