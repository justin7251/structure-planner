'use client';

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import { CalendarRange, ChartNoAxesColumn, Plus, Settings2, Sparkles, StickyNote } from 'lucide-react';
import { todayKey } from '@/lib/format';
import { useAppStore } from '@/store/use-app-store';
import { useMounted, useTicker } from '@/hooks/use-ticker';
import { useTaskReminders } from '@/hooks/use-task-reminders';
import { useDailyReminder } from '@/hooks/use-daily-reminder';
import { isPausedLog } from '@/lib/timer/engine';
import { cn } from '@/lib/utils';
import type { TabId } from '@/types';
import { ActiveTimerCard } from '@/components/active-timer-card';
import { WeekView } from '@/components/week-view';
import { OverviewView } from '@/components/overview-view';
import { HistoryView } from '@/components/history-view';
import { SettingsView } from '@/components/settings-view';
import { RatingSheet } from '@/components/rating-sheet';
import { TaskFormSheet } from '@/components/task-form-sheet';
import { TaskActionsSheet } from '@/components/task-actions-sheet';
import { ManualTimeSheet } from '@/components/manual-time-sheet';
import { NoteTakerSheet } from '@/components/note-taker-sheet';
import { AiPlanSheet } from '@/components/ai-plan-sheet';
import { CompletionNoteCard, CompletionSheet } from '@/components/completion-sheet';

const TABS: Array<{ id: TabId; label: string; icon: typeof CalendarRange }> = [
  { id: 'week', label: 'Weekly', icon: CalendarRange },
  { id: 'history', label: 'Achievements', icon: ChartNoAxesColumn },
  { id: 'settings', label: 'Settings', icon: Settings2 },
];

export function AppShell() {
  const mounted = useMounted();
  const storedTab = useAppStore((s) => s.activeTab);
  const activeTab = storedTab === 'today' || storedTab === 'inbox' ? 'week' : storedTab;
  const plannerDate = useAppStore((s) => s.plannerDateKey);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const activeTimer = useAppStore((s) => s.activeTimer);
  const activeLog = useAppStore((s) => (s.activeTimer ? s.logs[s.activeTimer.logId] : undefined));
  const taskFormOpen = useAppStore((s) => s.taskFormOpen);
  const taskActionsOpen = useAppStore((s) => s.taskActionsOpen);
  const manualTimeOpen = useAppStore((s) => s.manualTimeOpen);
  const noteTakerOpen = useAppStore((s) => s.noteTakerOpen);
  const aiPlanOpen = useAppStore((s) => s.aiPlanOpen);
  const openTaskForm = useAppStore((s) => s.openTaskForm);
  const openNoteTaker = useAppStore((s) => s.openNoteTaker);
  const openAiPlan = useAppStore((s) => s.openAiPlan);
  const completionTaskId = useAppStore((s) => s.completionTaskId);
  const dockRef = useRef<HTMLDivElement>(null);
  const [dockHeight, setDockHeight] = useState(160);

  useEffect(() => {
    const dock = dockRef.current;
    if (!dock) return;
    const observer = new ResizeObserver(() => setDockHeight(dock.getBoundingClientRect().height));
    observer.observe(dock);
    return () => observer.disconnect();
  }, [mounted]);

  // §4.4 recovery + first-run seed, after persisted state is available.
  useEffect(() => {
    if (!mounted) return;
    useAppStore.getState().ensureSeeded();
    useAppStore.getState().reconcile();

    // PWA: register the offline-shell service worker in production only,
    // so hot reload in dev is never served stale from cache.
    //
    // Update flow: sw.js skipWaiting()s a downloaded update, which fires
    // controllerchange here → one reload onto the new version. The guard
    // flag keeps it to a single reload (no loops on repeated events).
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js', { updateViaCache: 'none' })
        .then((reg) => {
          let reloading = false;
          navigator.serviceWorker.addEventListener('controllerchange', () => {
            // Only reload when an update took over (not on first install,
            // where no controller existed yet).
            if (navigator.serviceWorker.controller && !reloading) {
              reloading = true;
              window.location.reload();
            }
          });

          // Look for a new deploy when the user returns to the app and
          // once an hour, so updates surface without a store reinstall.
          const check = () => {
            if (document.visibilityState === 'visible') reg.update().catch(() => {});
          };
          document.addEventListener('visibilitychange', check);
          const hourly = window.setInterval(check, 60 * 60 * 1000);
          window.addEventListener('pagehide', () => {
            document.removeEventListener('visibilitychange', check);
            window.clearInterval(hourly);
          });
        })
        .catch(() => {});
    }
  }, [mounted]);

  // Recurring habits materialize a rolling horizon of occurrence tasks, and
  // active 30-day challenges materialize their three daily things. Top up on
  // load and whenever the app returns to the foreground (which also covers a
  // midnight rollover while the app was backgrounded).
  useEffect(() => {
    if (!mounted) return;
    const topUp = () => {
      const store = useAppStore.getState();
      store.materializeHabits();
      store.materializeChallengeTasks();
    };
    topUp();
    const onVisible = () => {
      if (document.visibilityState === 'visible') topUp();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [mounted]);

  // Keep the live timer honest across visibility changes (§4.4); paused is frozen.
  useTicker(!!activeTimer && !(activeLog && isPausedLog(activeLog)));

  // Upcoming, start, completion and unfinished-work reminders.
  useTaskReminders();

  // Evening check-in when today has no logged work or tomorrow has no plan.
  useDailyReminder();

  if (!mounted) {
    return (
      <div className="app-frame flex min-h-dvh items-center justify-center bg-background" role="status" aria-label="Loading">
        <div className="flex flex-col items-center gap-3 text-muted-foreground">
          <div className="size-10 animate-pulse rounded-full border-[3px] border-primary border-t-transparent" />
          <p className="text-sm">Loading your plan…</p>
        </div>
      </div>
    );
  }

  const fabHidden =
    taskFormOpen || taskActionsOpen || manualTimeOpen || noteTakerOpen || aiPlanOpen || !!completionTaskId;

  return (
    /* reducedMotion="user": framer-motion disables transform/layout
       animations for users whose OS asks for reduced motion (opacity
       still fades so state changes remain visible). CSS animations and
       transitions are handled by the global media rule in globals.css. */
    <MotionConfig reducedMotion="user">
      <div className="app-frame relative min-h-dvh bg-background" data-testid="app-shell">
      <main style={{ paddingBottom: dockHeight + 24 }}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            /* On the wide (md+) frame the Week dashboard fills the canvas;
               every other view keeps its centered phone column. */
            className={activeTab === 'week' ? undefined : 'mx-auto w-full max-w-[40rem]'}
          >
            {activeTab === 'week' && <WeekView />}
            {activeTab === 'overview' && <OverviewView />}
            {activeTab === 'history' && <HistoryView />}
            {activeTab === 'settings' && <SettingsView />}
          </motion.div>
        </AnimatePresence>
      </main>

      <div ref={dockRef} className="pointer-events-none fixed inset-x-0 bottom-0 z-40 mx-auto flex w-full max-w-[64rem] flex-col" data-testid="bottom-dock">
      <ActiveTimerCard />
      <CompletionNoteCard />

      {/* Keep quick actions above the timer and bottom navigation. */}
      <AnimatePresence>
        {!fabHidden && (
          <motion.div
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 28 }}
            className={cn('order-1 w-full px-4 pb-3', activeTab === 'week' ? 'md:px-6' : 'mx-auto max-w-md')}
            data-testid="fab-container"
          >
            <div className="flex items-end justify-end gap-3">
              <button
                onClick={() => openNoteTaker(null, activeTab === 'week' ? plannerDate : todayKey())}
                aria-label="Add note"
                data-testid="fab-add-note"
                className="pointer-events-auto inline-flex h-12 items-center gap-2 rounded-full border border-border bg-card px-4 text-sm font-medium shadow-lg transition-colors hover:bg-muted"
              >
                <StickyNote className="size-4" aria-hidden />
                Add note
              </button>
              <button
                onClick={openAiPlan}
                aria-label="Plan with AI"
                data-testid="fab-ai-plan"
                className="pointer-events-auto inline-flex h-12 items-center gap-2 rounded-full border border-border bg-card px-4 text-sm font-medium shadow-lg transition-colors hover:bg-muted"
              >
                <Sparkles className="size-4" aria-hidden />
                AI
              </button>
              <button
                onClick={() => openTaskForm(undefined, null, activeTab === 'week' ? plannerDate : todayKey())}
                aria-label="Add task"
                data-testid="fab-add-task"
                className="pointer-events-auto grid size-14 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/30 transition-transform active:scale-95"
              >
                <Plus className="size-6" strokeWidth={2.5} aria-hidden />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Bottom tab bar — app chrome, respects iOS safe area */}
      <nav
        aria-label="Primary"
        className="pointer-events-auto order-3 w-full border-t border-border/70 bg-background/95 pb-[max(env(safe-area-inset-bottom),0.5rem)] backdrop-blur-lg"
        data-testid="bottom-nav"
      >
        <div className="mx-auto grid max-w-xl grid-cols-3 px-1 pt-1.5">
          {TABS.map(({ id, label, icon: Icon }) => {
            const selected = activeTab === id;
            return (
              <button
                key={id}
                onClick={() => setActiveTab(id)}
                aria-current={selected || (id === 'week' && activeTab === 'overview') ? 'page' : undefined}
                data-testid={`tab-${id}`}
                className={cn(
                  'relative flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1.5 text-[10.5px] font-medium transition-colors',
                  selected ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <Icon className="size-5" strokeWidth={selected ? 2.4 : 2} aria-hidden />
                {label}
                {selected && (
                  <motion.span
                    layoutId="tab-pill"
                    className="absolute inset-x-4 top-0 h-[3px] rounded-full bg-primary"
                    transition={{ type: 'spring', stiffness: 500, damping: 40 }}
                  />
                )}
              </button>
            );
          })}
        </div>
      </nav>
      </div>

      <RatingSheet />
      <TaskFormSheet />
      <TaskActionsSheet />
      <ManualTimeSheet />
      <NoteTakerSheet />
      <AiPlanSheet />
      <CompletionSheet />
    </div>
    </MotionConfig>
  );
}
