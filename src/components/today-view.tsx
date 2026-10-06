'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { CalendarPlus, CheckCircle2, ChevronDown, ChevronRight, Inbox, Play, Check } from 'lucide-react';
import { differenceInCalendarDays, format } from 'date-fns';
import { selectSortedActiveTasks, selectTodayNotes, useAppStore } from '@/store/use-app-store';
import { tasksForDay, weekScope } from '@/lib/date-scope';
import { cn } from '@/lib/utils';
import { Timeline } from '@/components/timeline';
import {
  formatDuration,
  friendlyDayLabel,
  parseDayKey,
  tomorrowKey,
} from '@/lib/format';
import { iconMeta, taskColorMeta } from '@/lib/task-style';
import { NotesSection } from '@/components/notes-section';
import { NextUpCard } from '@/components/next-up-card';
import { RatingChip } from '@/components/rating-ui';
import { suggestNextTask } from '@/lib/suggest';
import { useTicker } from '@/hooks/use-ticker';
import { logElapsedSeconds } from '@/lib/timer/engine';
import { toast } from 'sonner';
import type { Rating, Task } from '@/types';

/** A carried-over task this old gets a gentle "review it" hint. */
const REVIEW_AFTER_DAYS = 3;

/**
 * Compact execution view, with optional timeline and collapsed daily review.
 */
export function TodayView() {
  const tasksRecord = useAppStore((s) => s.tasks);
  const tasks = useMemo(() => selectSortedActiveTasks(tasksRecord), [tasksRecord]);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const setOverviewDate = useAppStore((s) => s.setOverviewDate);
  const openTaskForm = useAppStore((s) => s.openTaskForm);
  const openTaskActions = useAppStore((s) => s.openTaskActions);
  const openManualTime = useAppStore((s) => s.openManualTime);
  const startTimer = useAppStore((s) => s.startTimer);
  const updateTask = useAppStore((s) => s.updateTask);
  const activeTimer = useAppStore((s) => s.activeTimer);
  const lastCompleted = useAppStore((s) => s.lastCompleted);
  const dismissLastCompleted = useAppStore((s) => s.dismissLastCompleted);
  const logsRecord = useAppStore((s) => s.logs);
  const notesRecord = useAppStore((s) => s.notes);
  const dailyGoalMinutes = useAppStore((s) => s.profile.settings.dailyGoalMinutes);
  const [view, setView] = useState<'list' | 'timeline'>('list');
  useTicker(true, activeTimer ? 1000 : 30000);
  const now = new Date();
  const todayKeyStr = format(now, 'yyyy-MM-dd');

  // Today's plan: undated tasks (legacy "any day") + tasks planned for today.
  // Inbox tasks are captured but not organised, so they stay out of the plan.
  // Plain filters — the lists are small and memoization here trips the
  // React-compiler lint (todayKeyStr is fresh every render).
  const todayTasks = tasksForDay(tasksRecord, logsRecord, todayKeyStr);
  const todayNotes = useMemo(() => selectTodayNotes(notesRecord), [notesRecord]);
  const todayLogs = Object.values(logsRecord).filter((l) => l.dateKey === todayKeyStr);
  const activeLog = activeTimer ? logsRecord[activeTimer.logId] : undefined;
  // Include the in-flight session so today's progress moves while you work.
  // A session that belongs to another day (started before midnight) stays there.
  const activeElapsedSeconds =
    activeLog &&
    activeLog.dateKey === todayKeyStr &&
    activeLog.actualDurationSeconds == null
      ? logElapsedSeconds(activeLog)
      : 0;
  const trackedSeconds =
    todayLogs.reduce((acc, l) => acc + (l.actualDurationSeconds ?? 0), 0) +
    activeElapsedSeconds;
  const dailyGoalSeconds =
    dailyGoalMinutes != null && dailyGoalMinutes > 0 ? dailyGoalMinutes * 60 : null;
  const dailyGoalPercent =
    dailyGoalSeconds != null
      ? Math.min(100, Math.round((trackedSeconds / dailyGoalSeconds) * 100))
      : 0;
  const dailyGoalMet = dailyGoalSeconds != null && trackedSeconds >= dailyGoalSeconds;

  // Celebrate the crossing once, not every time Today re-renders while over
  // goal. Seeding the ref from the first render avoids a retroactive toast
  // when the app opens after the goal was already met.
  const prevGoalMetRef = useRef(dailyGoalMet);
  useEffect(() => {
    if (dailyGoalMet && !prevGoalMetRef.current) {
      toast.success('Daily goal met', {
        description: `${formatDuration(trackedSeconds)} tracked today.`,
      });
    }
    prevGoalMetRef.current = dailyGoalMet;
  }, [dailyGoalMet, trackedSeconds]);

  const completedIds = new Set(
    todayLogs.filter((l) => l.status === 'completed').map((l) => l.taskId),
  );

  // Completed work leaves the plan and lives in a collapsed review section.
  const activeTodayTasks = todayTasks.filter((t) => !completedIds.has(t.id));
  const completedToday = todayTasks
    .filter((t) => completedIds.has(t.id))
    .map((task) => {
      const logs = todayLogs.filter((l) => l.taskId === task.id && l.status === 'completed');
      return {
        task,
        seconds: logs.reduce((acc, l) => acc + (l.actualDurationSeconds ?? 0), 0),
        rating: logs.find((l) => l.rating)?.rating ?? null,
      };
    });
  const completedSeconds = completedToday.reduce((acc, item) => acc + item.seconds, 0);
  const doneCount = completedToday.length;
  const remainingCount = todayTasks.length - doneCount;
  const allTodayDone = todayTasks.length > 0 && activeTodayTasks.length === 0;


  // Unfinished one-off tasks from earlier days — never auto-rolled. Habit and
  // challenge occurrences are daily practice, not backlog, so they stay out.
  const allCompletedIds = new Set(
    Object.values(logsRecord)
      .filter((l) => l.status === 'completed')
      .map((l) => l.taskId),
  );
  const carriedOver = tasks
    .filter(
      (t) =>
        !t.inboxed &&
        !!t.scheduledDateKey &&
        t.scheduledDateKey >= weekScope(todayKeyStr).start &&
        t.scheduledDateKey < todayKeyStr &&
        !t.habitId &&
        !t.challengeId &&
        !allCompletedIds.has(t.id),
    )
    .sort((a, b) =>
      `${b.scheduledDateKey}:${b.scheduledStart ?? '99:99'}`.localeCompare(
        `${a.scheduledDateKey}:${a.scheduledStart ?? '99:99'}`,
      ),
    )
    .map((task) => ({
      task,
      daysWaiting: differenceInCalendarDays(now, parseDayKey(task.scheduledDateKey!)),
    }));

  // The system makes the small decision: which unfinished task is next.
  // Advisory only, and suppressed while a timer already owns the moment.
  const suggestion = activeTimer ? null : suggestNextTask({ tasks: todayTasks, logs: logsRecord, now });
  const showNiceWork = !!lastCompleted && !activeTimer && !(allTodayDone && !suggestion);

  const goOverview = (key?: string) => {
    if (key) setOverviewDate(key);
    setActiveTab('overview');
  };

  const startSuggested = () => {
    if (!suggestion) return;
    if (!startTimer(suggestion.task.id)) {
      toast.warning('A timer is already running', {
        description: 'Pause or finish the current task first.',
      });
    }
  };

  const moveCarriedOver = (taskId: string, target: 'today' | 'tomorrow' | 'inbox') => {
    if (target === 'inbox') {
      updateTask(taskId, { inboxed: true, scheduledDateKey: null, scheduledStart: null });
      toast.success('Returned to Inbox');
      return;
    }
    updateTask(taskId, {
      inboxed: false,
      scheduledDateKey: target === 'today' ? todayKeyStr : tomorrowKey(),
    });
    toast.success(target === 'today' ? 'Kept for today' : 'Moved to tomorrow');
  };

  return (
    <div className="px-4 pt-5" data-testid="today-view">
      <header className="mb-5">
        <button onClick={() => goOverview(todayKeyStr)} className="flex min-h-11 items-center gap-2 text-left" aria-label="Open calendar">
          <h1 className="text-2xl font-bold">Today</h1>
          <span className="text-sm text-muted-foreground">{format(now, 'EEE, d MMM')}</span>
          <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
        </button>
        <p className="text-sm text-muted-foreground" data-testid="day-summary">
          {doneCount} done &middot; {remainingCount} left &middot; {formatDuration(trackedSeconds)} tracked
        </p>
        {dailyGoalSeconds != null && (
          <div className="mt-2" role="progressbar" aria-label="Daily goal" aria-valuemin={0} aria-valuemax={100} aria-valuenow={dailyGoalPercent}>
            <div className="h-1 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary" style={{ width: `${dailyGoalPercent}%` }} /></div>
            <p className="mt-1 text-xs text-muted-foreground">{dailyGoalMet ? 'Goal met' : `${formatDuration(trackedSeconds)} of ${formatDuration(dailyGoalSeconds)} goal`}</p>
          </div>
        )}
      </header>

      <NextUpCard suggestion={suggestion} showNiceWork={showNiceWork} onStart={startSuggested} onOpen={() => suggestion && openTaskActions(suggestion.task.id)} onDismiss={dismissLastCompleted} />

      <section className="mt-5" aria-label="Today's plan">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold">Your plan</h2>
          <div className="flex rounded-lg bg-muted p-0.5" aria-label="Plan display">
            {(['list', 'timeline'] as const).map((mode) => <button key={mode} aria-pressed={view === mode} onClick={() => setView(mode)} className={cn('min-h-9 rounded-md px-3 text-xs capitalize', view === mode && 'bg-background shadow-sm')}>{mode}</button>)}
          </div>
        </div>
        {todayTasks.length === 0 ? <EmptyPlan onAdd={() => openTaskForm(undefined, undefined, todayKeyStr)} onOpenInbox={() => setActiveTab('inbox')} />
          : allTodayDone ? <AllDoneCard doneCount={doneCount} trackedSeconds={completedSeconds} />
          : <>
            {view === 'timeline' && <div className="overflow-hidden rounded-xl border"><Timeline /></div>}
            <ul className="divide-y rounded-xl border bg-card">
              {activeTodayTasks.filter((t) => view === 'list' || !t.scheduledStart).map((task) => (
                <li key={task.id} className="flex items-center gap-2 p-3">
                  <button onClick={() => openTaskActions(task.id)} className="min-w-0 flex-1 text-left">
                    <span className="block truncate text-sm font-medium">{task.title}</span>
                    <span className="text-xs text-muted-foreground">{task.scheduledStart ?? 'Anytime'} &middot; {formatDuration(task.expectedDurationMinutes * 60)}</span>
                  </button>
                  {activeTimer?.taskId === task.id ? <span className="text-xs text-primary">Active</span> : <>
                    <button disabled={!!activeTimer} onClick={() => startTimer(task.id)} aria-label={`Start ${task.title}`} className="flex min-h-11 items-center gap-1 rounded-lg px-3 text-sm font-medium text-primary hover:bg-muted disabled:opacity-40"><Play className="size-4" aria-hidden />Start</button>
                    <button onClick={() => useAppStore.getState().requestFinish(task.id)} aria-label={`Complete ${task.title}`} className="grid size-11 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted"><Check className="size-4" aria-hidden /></button>
                  </>}
                </li>
              ))}
            </ul>
          </>}
      </section>
      {completedToday.length > 0 && <CompletedTodaySection items={completedToday} />}
      {carriedOver.length > 0 && (
        <details className="mt-4 rounded-xl border px-3 py-2" data-testid="carried-over">
          <summary className="cursor-pointer py-2 text-sm text-muted-foreground">{carriedOver.length} tasks waiting for review</summary>
          <ul className="mt-2 space-y-2">{carriedOver.map(({ task, daysWaiting }) => <CarriedOverRow key={task.id} task={task} daysWaiting={daysWaiting} onMove={moveCarriedOver} />)}</ul>
        </details>
      )}
      <details className="mt-4 text-sm text-muted-foreground">
        <summary className="cursor-pointer py-3">Notes & more</summary>
        <NotesSection notes={todayNotes} />
        <button onClick={() => openManualTime()} className="min-h-11 py-2">Log past time</button>
      </details>
    </div>
  );
}

/** Yesterday's unfinished one-off — keep it, move it, or return it to Inbox. */
function CarriedOverRow({
  task,
  daysWaiting,
  onMove,
}: {
  task: Task;
  daysWaiting: number;
  onMove: (taskId: string, target: 'today' | 'tomorrow' | 'inbox') => void;
}) {
  const openTaskActions = useAppStore((s) => s.openTaskActions);
  const meta = taskColorMeta(task.color);
  const { Icon } = iconMeta(task.icon);

  return (
    <li
      className="rounded-xl border bg-card px-2.5 py-2"
      data-testid={`carried-over-${task.id}`}
    >
      <button
        onClick={() => openTaskActions(task.id)}
        className="flex w-full items-center gap-2.5 rounded-lg text-left transition-colors hover:bg-muted/40"
        aria-label={`Review ${task.title}`}
      >
        <span
          className="grid size-8 shrink-0 place-items-center rounded-full text-white"
          style={{ backgroundColor: meta.hex }}
        >
          <Icon className="size-3.5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="block truncate text-sm font-semibold">{task.title}</span>
            {daysWaiting >= REVIEW_AFTER_DAYS && (
              <span
                className="shrink-0 rounded-full bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400"
                title={`Waiting ${daysWaiting} days — open to review`}
              >
                Review · {daysWaiting}d
              </span>
            )}
          </span>
          <span className="block truncate text-[11px] tabular-nums text-muted-foreground">
            From {friendlyDayLabel(task.scheduledDateKey!)} · {task.scheduledStart ?? 'anytime'} ·{' '}
            {formatDuration(task.expectedDurationMinutes * 60)}
          </span>
        </span>
      </button>
      <div className="mt-1.5 flex gap-1.5 pl-10">
        <button
          type="button"
          onClick={() => onMove(task.id, 'today')}
          data-testid={`carried-today-${task.id}`}
          className="h-8 flex-1 rounded-lg border border-primary/30 bg-primary/5 text-[11px] font-semibold text-primary transition-colors hover:bg-primary/10 active:scale-[0.98]"
        >
          Today
        </button>
        <button
          type="button"
          onClick={() => onMove(task.id, 'tomorrow')}
          data-testid={`carried-tomorrow-${task.id}`}
          className="h-8 flex-1 rounded-lg border bg-background text-[11px] font-semibold transition-colors hover:bg-muted/50 active:scale-[0.98]"
        >
          Tomorrow
        </button>
        <button
          type="button"
          onClick={() => onMove(task.id, 'inbox')}
          data-testid={`carried-inbox-${task.id}`}
          className="h-8 flex-1 rounded-lg border bg-background text-[11px] font-semibold text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground active:scale-[0.98]"
        >
          Inbox
        </button>
      </div>
    </li>
  );
}

interface CompletedTodayItem {
  task: Task;
  seconds: number;
  rating: Rating | null;
}

/** Collapsed by default — completed work stays available without crowding Today. */
function CompletedTodaySection({ items }: { items: CompletedTodayItem[] }) {
  const openTaskActions = useAppStore((s) => s.openTaskActions);

  return (
    <details
      className="group mt-5 overflow-hidden rounded-2xl border bg-card/40"
      data-testid="completed-today"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5 [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          <CheckCircle2 className="size-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden />
          Completed
          <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] tabular-nums">
            {items.length}
          </span>
        </span>
        <ChevronDown
          className="size-4 text-muted-foreground transition-transform group-open:rotate-180"
          aria-hidden
        />
      </summary>
      <ul className="flex flex-col gap-1 px-2.5 pb-2.5">
        {items.map(({ task, seconds, rating }) => {
          const meta = taskColorMeta(task.color);
          const { Icon } = iconMeta(task.icon);
          return (
            <li key={task.id}>
              <button
                type="button"
                onClick={() => openTaskActions(task.id)}
                data-testid={`completed-${task.id}`}
                className="flex w-full items-center gap-2.5 rounded-lg px-1 py-1.5 text-left transition-colors hover:bg-muted/40"
              >
                <span
                  className="grid size-7 shrink-0 place-items-center rounded-full text-white"
                  style={{ backgroundColor: meta.hex }}
                >
                  <Icon className="size-3.5" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{task.title}</span>
                  <span className="block truncate text-[11px] tabular-nums text-muted-foreground">
                    {seconds > 0 ? `${formatDuration(seconds)} tracked` : 'Done · untimed'}
                  </span>
                </span>
                {rating && <RatingChip rating={rating} />}
              </button>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

function AllDoneCard({ doneCount, trackedSeconds }: { doneCount: number; trackedSeconds: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      className="flex flex-col items-center gap-3 px-6 py-10 text-center"
      data-testid="all-done"
    >
      <div className="grid size-12 place-items-center rounded-full bg-emerald-500/10">
        <CheckCircle2 className="size-6 text-emerald-600 dark:text-emerald-400" aria-hidden />
      </div>
      <div>
        <p className="font-semibold">All done for today</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {doneCount} {doneCount === 1 ? 'task' : 'tasks'} completed
          {trackedSeconds > 0 && <> · {formatDuration(trackedSeconds)} tracked</>}.
        </p>
        <p className="mt-1 text-xs text-muted-foreground/80">
          Today&apos;s plan is complete. Add something to the Inbox, or enjoy the rest of your day.
        </p>
      </div>
    </motion.div>
  );
}

function EmptyPlan({ onAdd, onOpenInbox }: { onAdd: () => void; onOpenInbox: () => void }) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      className="flex flex-col items-center gap-3 px-6 py-12 text-center"
    >
      <div className="flex size-12 items-center justify-center rounded-full bg-primary/10">
        <CalendarPlus className="size-6 text-primary" aria-hidden />
      </div>
      <div>
        <p className="font-semibold">Nothing planned for today</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Add a task for today, or choose something from Inbox.
        </p>
      </div>
      <div className="mt-1 flex flex-col items-center gap-2">
        <button
          onClick={onAdd}
          className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-transform active:scale-[0.98]"
          data-testid="empty-add-task"
        >
          <CalendarPlus className="size-4" aria-hidden />
          Add a task
        </button>
        <button
          onClick={onOpenInbox}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
          data-testid="empty-open-inbox"
        >
          <Inbox className="size-4" aria-hidden />
          Open Inbox
        </button>
      </div>
    </motion.div>
  );
}
