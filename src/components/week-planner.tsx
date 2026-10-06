'use client';

import { useRef, useState } from 'react';
import { addDays, addWeeks, format, startOfWeek } from 'date-fns';
import { CalendarDays, Check, ChevronLeft, ChevronRight, Play, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { useAppStore } from '@/store/use-app-store';
import { notesInScope, tasksForDay, tasksForLater } from '@/lib/date-scope';
import { dateKeyOf, formatDuration, parseDayKey, todayKey, tomorrowKey } from '@/lib/format';
import { leafSteps } from '@/lib/planning';
import { challengeDayIndex, challengeDayProgress, findActiveChallenge } from '@/lib/challenge';
import { cn } from '@/lib/utils';
import { NotesSection } from '@/components/notes-section';
import { ChallengeTracker } from '@/components/challenge-tracker';
import { Timeline } from '@/components/timeline';
import type { Task } from '@/types';

export function WeekPlanner() {
  const tasksRecord = useAppStore((s) => s.tasks);
  const logsRecord = useAppStore((s) => s.logs);
  const notesRecord = useAppStore((s) => s.notes);
  const challenges = useAppStore((s) => s.challenges);
  const activeTimer = useAppStore((s) => s.activeTimer);
  const dailyGoal = useAppStore((s) => s.profile.settings.dailyGoalMinutes);
  const selectedKey = useAppStore((s) => s.plannerDateKey);
  const setSelectedKey = useAppStore((s) => s.setPlannerDate);
  const openTaskForm = useAppStore((s) => s.openTaskForm);
  const [showDays, setShowDays] = useState(false);
  const [view, setView] = useState<'tasks' | 'timeline' | 'challenges'>('tasks');
  const timelineScrollRef = useRef<HTMLDivElement>(null);
  const challenge = findActiveChallenge(challenges);
  const selected = parseDayKey(selectedKey);
  const isToday = selectedKey === todayKey();
  const dayTitle = isToday ? 'Today' : selectedKey === tomorrowKey() ? 'Tomorrow' : format(selected, 'EEEE');
  const weekStart = startOfWeek(selected, { weekStartsOn: 1 });
  const startKey = dateKeyOf(weekStart);
  const endKey = dateKeyOf(addDays(weekStart, 6));
  const logs = Object.values(logsRecord);
  const tasks = Object.values(tasksRecord).filter((t) => !t.archived);
  const doneIds = new Set(logs.filter((l) => l.status === 'completed').map((l) => l.taskId));
  const dayLogs = logs.filter((l) => l.dateKey === selectedKey);
  const dayDone = new Set(dayLogs.filter((l) => l.status === 'completed').map((l) => l.taskId));
  const weekDone = new Set(logs.filter((l) => l.dateKey >= startKey && l.dateKey <= endKey && l.status === 'completed').map((l) => l.taskId));
  const dayTasks = tasksForDay(tasksRecord, logsRecord, selectedKey)
    .sort((a, b) => Number(b.priority === 'mit') - Number(a.priority === 'mit') || (a.scheduledStart ?? '99:99').localeCompare(b.scheduledStart ?? '99:99') || a.createdAt.localeCompare(b.createdAt));
  const pending = dayTasks.filter((t) => !doneIds.has(t.id));
  const completed = dayTasks.filter((t) => dayDone.has(t.id));
  const nextTask = !activeTimer ? pending[0] : null;
  const remaining = pending.filter((t) => t.id !== nextTask?.id);
  const later = tasksForLater(tasksRecord, logsRecord, todayKey());
  const carried = tasks.filter((t) => !t.inboxed && t.scheduledDateKey && t.scheduledDateKey >= startKey && t.scheduledDateKey < selectedKey && !t.habitId && !t.challengeId && !doneIds.has(t.id));
  const notes = notesInScope(notesRecord, { start: selectedKey, end: selectedKey });
  const savedSeconds = dayLogs.reduce((sum, log) => sum + (log.actualDurationSeconds ?? 0), 0);
  const addTask = () => openTaskForm(undefined, null, selectedKey);

  return (
    <div className="mx-auto max-w-[44rem] space-y-5 px-4 pt-5 md:px-6" data-testid="week-planner">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{dayTitle}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{format(selected, 'EEEE, d MMMM')}</p>
        </div>
        <button onClick={() => setShowDays((open) => !open)} aria-expanded={showDays} className="inline-flex min-h-11 items-center gap-2 rounded-xl border bg-card px-3 text-sm">
          <CalendarDays className="size-4" aria-hidden />Choose a day
        </button>
      </header>

      <div className="flex gap-1 rounded-xl border bg-card p-1" role="group" aria-label="Weekly view">
        {(['tasks', 'timeline', 'challenges'] as const).map((value) => <button key={value} data-testid={`weekly-view-${value}`} onClick={() => setView(value)} aria-pressed={view === value} className={cn('min-h-11 min-w-0 flex-1 rounded-lg px-2 text-sm font-semibold', view === value ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted')}>
          {value === 'tasks' ? `Tasks${pending.length ? ` (${pending.length})` : ''}` : value === 'timeline' ? 'Timeline' : 'Challenges'}
        </button>)}
      </div>

      {showDays && (
        <section className="space-y-3 rounded-2xl border bg-card p-3" aria-label="Choose a day">
          <div className="flex items-center gap-1">
            <button onClick={() => setSelectedKey(dateKeyOf(addWeeks(selected, -1)))} aria-label="Previous week" className="grid size-11 place-items-center rounded-lg hover:bg-muted"><ChevronLeft className="size-5" /></button>
            <button onClick={() => setSelectedKey(todayKey())} className="min-h-11 rounded-lg px-3 text-sm font-medium hover:bg-muted">Today</button>
            <button onClick={() => setSelectedKey(tomorrowKey())} className="min-h-11 rounded-lg px-3 text-sm font-medium hover:bg-muted">Tomorrow</button>
            <button onClick={() => setSelectedKey(dateKeyOf(addWeeks(selected, 1)))} aria-label="Next week" className="ml-auto grid size-11 place-items-center rounded-lg hover:bg-muted"><ChevronRight className="size-5" /></button>
          </div>
          <p className="text-center text-xs text-muted-foreground">{format(weekStart, 'd MMM')} – {format(addDays(weekStart, 6), 'd MMM yyyy')}</p>
          <div className="grid grid-cols-7 gap-1" role="group" aria-label="Select a day">
            {Array.from({ length: 7 }, (_, i) => {
              const date = addDays(weekStart, i);
              const key = dateKeyOf(date);
              return <button key={key} aria-label={format(date, 'EEEE, d MMMM')} aria-pressed={selectedKey === key} onClick={() => setSelectedKey(key)} className={cn('flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl text-xs', selectedKey === key ? 'bg-primary/10 font-semibold text-primary' : 'text-muted-foreground hover:bg-muted')}><span>{format(date, 'EEE')}</span><span className="text-base">{format(date, 'd')}</span></button>;
            })}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2">
            <p className="text-xs text-muted-foreground">{weekDone.size} {weekDone.size === 1 ? 'task' : 'tasks'} finished this week</p>
            <button onClick={() => { const store = useAppStore.getState(); store.setOverviewDate(selectedKey); store.setActiveTab('overview'); }} className="min-h-11 px-2 text-sm text-primary">See calendar</button>
          </div>
        </section>
      )}

      {view === 'challenges' ? <section aria-label="Challenges" data-testid="weekly-challenges"><ChallengeTracker /></section> : view === 'timeline' ? <section aria-label="Day timeline" data-testid="weekly-timeline"><h2 className="mb-3 text-lg font-semibold">{dayTitle} · Timeline</h2><div ref={timelineScrollRef} className="max-h-[65dvh] overflow-y-auto rounded-xl border"><Timeline key={selectedKey} dateKey={selectedKey} scrollContainerRef={timelineScrollRef} /></div></section> : <>
      {challenge && <button onClick={() => setView('challenges')} className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border bg-card px-3 py-2 text-left" data-testid="challenge-summary">
        <span className="min-w-0 truncate text-sm"><span className="font-semibold">Challenge</span><span className="text-muted-foreground"> · {challenge.goal}</span></span>
        <span className="shrink-0 text-xs font-medium text-primary">{challengeDayIndex(challenge, selectedKey) == null ? 'View' : `${challengeDayProgress(challenge, selectedKey)} of ${challenge.things.length} done`}</span>
      </button>}

      <section aria-label="What to do" className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div><h2 className="text-lg font-semibold">Your tasks</h2>{pending.length > 0 && <p className="text-xs text-muted-foreground">{pending.length} left{completed.length > 0 && ` · ${completed.length} finished`}</p>}</div>
          <button onClick={addTask} className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-primary px-3 text-sm font-semibold text-primary-foreground"><Plus className="size-4" aria-hidden />Add task</button>
        </div>
        {pending.length === 0 && (
          <div className="rounded-2xl border border-dashed p-5">
            <p className="text-sm text-muted-foreground">{completed.length ? 'You can add something else, or take a break.' : 'Add something you want to do. Start when you are ready.'}</p>
          </div>
        )}
        {nextTask && <div><h3 className="mb-2 text-sm font-semibold text-primary">Do this next</h3><ul><PlanRow task={nextTask} /></ul></div>}
        {remaining.length > 0 && <ul className="divide-y overflow-hidden rounded-xl border bg-card" data-testid="remaining-tasks">{remaining.map((task) => <PlanRow key={task.id} task={task} compact />)}</ul>}
      </section>

      {completed.length > 0 && <details className="rounded-xl border bg-card p-3" data-testid="finished-tasks">
        <summary className="cursor-pointer py-1 text-sm font-semibold">What I finished ({completed.length})</summary>
        <ul className="mt-3 space-y-2">{completed.map((task) => <PlanRow key={task.id} task={task} done compact result={dayLogs.filter((l) => l.taskId === task.id && l.status === 'completed').at(-1)?.actualOutcome} />)}</ul>
      </details>}

      {later.length > 0 && (
        <details className="rounded-2xl border bg-card p-4" data-testid="for-later">
          <summary className="cursor-pointer text-sm font-semibold">For later ({later.length})</summary>
          <ul className="mt-3 space-y-2">{later.map((task) => <li key={task.id} className="flex flex-wrap items-center gap-x-3"><button onClick={() => useAppStore.getState().openTaskActions(task.id)} className="min-h-11 min-w-0 flex-1 break-words text-left text-sm">{task.title}</button><button data-testid={`later-add-${task.id}`} onClick={() => useAppStore.getState().scheduleInboxTask(task.id, selectedKey)} className="min-h-11 text-sm font-medium text-primary">{isToday ? 'Do today' : `Add to ${dayTitle.toLowerCase()}`}</button></li>)}</ul>
        </details>
      )}
      {carried.length > 0 && <details className="rounded-2xl border bg-card p-4"><summary className="cursor-pointer text-sm font-semibold">Still to do this week ({carried.length})</summary><ul className="mt-3 space-y-2">{carried.map((task) => <li key={task.id} className="flex items-center gap-3"><button onClick={() => useAppStore.getState().openTaskActions(task.id)} className="min-h-11 min-w-0 flex-1 break-words text-left text-sm">{task.title}</button><button onClick={() => useAppStore.getState().scheduleInboxTask(task.id, selectedKey)} className="min-h-11 shrink-0 text-sm font-medium text-primary">{isToday ? 'Do today' : 'Add to this day'}</button></li>)}</ul></details>}
      {notes.length > 0 && <details className="rounded-2xl border bg-card p-4"><summary className="cursor-pointer text-sm font-semibold">My notes ({notes.length})</summary><NotesSection notes={notes} /></details>}

      {dailyGoal != null && dailyGoal > 0 && <div><p className="mb-1 text-xs text-muted-foreground">{formatDuration(savedSeconds)} saved toward your {dailyGoal} minute daily goal</p><progress aria-label="Daily tracked time goal" max={dailyGoal * 60} value={savedSeconds} className="h-1.5 w-full accent-primary" /></div>}
      </>}
    </div>
  );
}

function PlanRow({ task, done = false, result, compact = false }: { task: Task; done?: boolean; result?: string | null; compact?: boolean }) {
  const activeTimer = useAppStore((s) => s.activeTimer);
  const leaves = leafSteps(task.steps ?? []);
  const running = activeTimer?.taskId === task.id;
  const start = () => {
    if (!useAppStore.getState().startTimer(task.id)) toast('Finish your current task, or choose Later, before starting another.');
  };
  if (compact) return (
    <li className={cn('flex min-h-16 items-center gap-2 px-3 py-2', done && 'rounded-lg bg-emerald-500/5')}>
      <button data-testid={`plan-task-${task.id}`} onClick={() => useAppStore.getState().openTaskActions(task.id)} className="min-h-11 min-w-0 flex-1 text-left">
        <span className="line-clamp-2 break-words text-sm font-medium">{task.title}</span>
        {(running || task.scheduledStart || leaves.length > 0) && <span className="mt-0.5 block text-xs text-muted-foreground">{running ? 'Working on this' : [task.scheduledStart, leaves.length > 0 ? `${leaves.filter((s) => s.done).length}/${leaves.length} steps` : null].filter(Boolean).join(' · ')}</span>}
        {done && (result || task.actualOutcome || task.outcome) && <span className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{result || task.actualOutcome || task.outcome}</span>}
      </button>
      {done ? <Check className="size-4 shrink-0 text-emerald-600" aria-label="Done" /> : <div className="flex shrink-0 gap-1">
        {!running && <button onClick={start} disabled={!!activeTimer} aria-label={`Start ${task.title}`} className="min-h-11 rounded-lg bg-primary/10 px-2 text-xs font-semibold text-primary disabled:opacity-40">Start</button>}
        <button onClick={() => useAppStore.getState().requestFinish(task.id)} aria-label={`Done ${task.title}`} className="min-h-11 rounded-lg px-2 text-xs font-medium hover:bg-muted">Done</button>
      </div>}
    </li>
  );
  return (
    <li className={cn('rounded-xl border bg-card p-3', done && 'border-emerald-500/25 bg-emerald-500/5')}>
      <div className="flex items-start gap-2">
        <button data-testid={`plan-task-${task.id}`} onClick={() => useAppStore.getState().openTaskActions(task.id)} className="min-h-11 min-w-0 flex-1 text-left">
          <span className="block break-words text-base font-semibold">{task.title}</span>
          {task.priority === 'mit' && !done && <span className="mt-1 block text-xs font-medium text-primary">Important</span>}
          {(done ? result || task.actualOutcome || task.outcome : task.outcome) && <span className="mt-1 block break-words text-sm text-muted-foreground">{done ? result || task.actualOutcome || task.outcome : task.outcome}</span>}
          {!done && task.scheduledStart && <span className="mt-1 block text-xs text-muted-foreground">Starts at {task.scheduledStart}</span>}
          {leaves.length > 0 && <span className="mt-1 block text-xs text-muted-foreground">{leaves.filter((s) => s.done).length} of {leaves.length} steps done</span>}
        </button>
        {done && <Check className="mt-2 size-5 shrink-0 text-emerald-600" aria-label="Done" />}
      </div>
      {!done && <div className="mt-2 flex flex-wrap gap-2">
        {running ? <button onClick={() => useAppStore.getState().openTaskActions(task.id)} className="min-h-11 rounded-xl bg-primary/10 px-4 text-sm font-semibold text-primary">Working on this</button> : <button onClick={start} disabled={!!activeTimer} aria-label={`Start ${task.title}`} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-40"><Play className="size-4" aria-hidden />Start</button>}
        <button onClick={() => useAppStore.getState().requestFinish(task.id)} aria-label={`Done ${task.title}`} className="inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 text-sm font-medium"><Check className="size-4" aria-hidden />Done</button>
      </div>}
    </li>
  );
}
