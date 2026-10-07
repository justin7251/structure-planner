'use client';

import { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { useAppStore } from '@/store/use-app-store';
import { dateKeyOf, formatDuration, friendlyDayLabel, parseDayKey, todayKey } from '@/lib/format';
import { logsInScope, notesInScope, weekScope } from '@/lib/date-scope';
import { cn } from '@/lib/utils';
import { addDays, format } from 'date-fns';

export function HistoryView() {
  const tasks = useAppStore((s) => s.tasks);
  const logsRecord = useAppStore((s) => s.logs);
  const notesRecord = useAppStore((s) => s.notes);
  const plannerDate = useAppStore((s) => s.plannerDateKey);
  const [period, setPeriod] = useState<'day' | 'week' | 'all'>('week');
  const [date, setDate] = useState(plannerDate);
  const [focusedDay, setFocusedDay] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [pages, setPages] = useState(1);
  const scope = period === 'week' ? weekScope(date) : { start: date, end: date };
  const logs = period === 'all' ? Object.values(logsRecord) : logsInScope(logsRecord, scope);
  const completed = logs.filter((l) => l.status === 'completed')
    .sort((a, b) => (b.completedAt ?? b.dateKey).localeCompare(a.completedAt ?? a.dateKey));
  const achievements = completed.filter((log, index, all) => tasks[log.taskId] &&
    all.findIndex((l) => l.taskId === log.taskId && l.dateKey === log.dateKey) === index);
  const visibleAchievements = focusedDay ? achievements.filter((log) => log.dateKey === focusedDay) : achievements;
  const visibleScope = focusedDay ? { start: focusedDay, end: focusedDay } : scope;
  const notes = (period === 'all' ? Object.values(notesRecord) : notesInScope(notesRecord, visibleScope))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const doneIds = new Set(completed.map((log) => log.taskId));
  const partial = logs.filter((l) => l.status === 'abandoned' && l.actualDurationSeconds != null && !doneIds.has(l.taskId) && (!focusedDay || l.dateKey === focusedDay));
  const tracked = logs.filter((log) => !focusedDay || log.dateKey === focusedDay).reduce((sum, l) => sum + (l.actualDurationSeconds ?? 0), 0);
  const limit = showAll ? pages * 30 : 3;
  const thisWeek = weekScope(todayKey());
  const periodLabel = period === 'all' ? 'in total' : period === 'week'
    ? scope.start === thisWeek.start ? 'this week' : 'that week'
    : date === todayKey() ? 'today' : `on ${format(parseDayKey(date), 'd MMM')}`;
  const resetList = () => { setFocusedDay(null); setShowAll(false); setPages(1); };
  const choosePeriod = (value: typeof period) => { setPeriod(value); resetList(); };
  const chooseDay = (value: string) => { setFocusedDay((current) => current === value ? null : value); setShowAll(false); setPages(1); };

  return (
    <div className="space-y-5 px-4 pt-5" data-testid="history-view">
      <header><h1 className="text-2xl font-bold">Achievements</h1></header>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-xl border bg-card p-1" role="group" aria-label="Review period">
          {(['day', 'week'] as const).map((value) => <button key={value} data-testid={`achievements-scope-${value}`} onClick={() => choosePeriod(value)} aria-pressed={period === value} className={cn('min-h-11 rounded-lg px-4 text-sm capitalize', period === value && 'bg-primary/10 font-semibold text-primary')}>{value}</button>)}
        </div>
        <details className="rounded-xl border bg-card px-3" data-testid="achievement-date-options">
          <summary className="cursor-pointer py-3 text-sm text-muted-foreground">Choose a date</summary>
          <label className="mb-3 grid gap-2 text-xs text-muted-foreground">Date<input type="date" aria-label="Review date" value={date} onChange={(e) => { if (e.target.value) { setDate(e.target.value); if (period === 'all') setPeriod('week'); resetList(); } }} className="min-h-11 rounded-lg border bg-background px-3 text-sm text-foreground" /></label>
          <button data-testid="achievements-scope-all" onClick={() => choosePeriod('all')} className="mb-2 min-h-11 text-sm text-primary">View all history</button>
        </details>
      </div>

      <section className="rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-5" aria-label="Achievement summary">
        <p className="text-sm text-muted-foreground">You finished</p>
        <p className="mt-1 text-5xl font-bold tabular-nums" data-testid="achievement-total">{achievements.length}</p>
        <p className="mt-2 text-sm font-medium">{achievements.length === 1 ? 'task' : 'tasks'} {periodLabel}</p>
        {period !== 'all' && <p className="mt-1 text-xs text-muted-foreground">{period === 'week' ? `${format(parseDayKey(scope.start), 'd MMM')} – ${format(parseDayKey(scope.end), 'd MMM')}` : friendlyDayLabel(date)}</p>}
      </section>

      {period === 'week' && <div className="grid grid-cols-7 gap-1" role="group" aria-label="Achievements by day">
        {Array.from({ length: 7 }, (_, index) => {
          const day = addDays(parseDayKey(scope.start), index);
          const key = dateKeyOf(day);
          const count = achievements.filter((log) => log.dateKey === key).length;
          return <button key={key} data-testid={`achievement-day-${key}`} onClick={() => chooseDay(key)} aria-label={`${format(day, 'EEEE, d MMMM')}, ${count} finished`} aria-pressed={focusedDay === key} className={cn('flex min-h-20 flex-col items-center justify-center gap-1 rounded-xl border text-xs', focusedDay === key ? 'border-primary bg-primary/10 text-primary' : 'bg-card text-muted-foreground')}><span>{format(day, 'EEE')}</span><span className={cn('text-xl font-semibold tabular-nums', count > 0 && 'text-emerald-700 dark:text-emerald-400')}>{count || '—'}</span></button>;
        })}
      </div>}

      <section aria-label="Achievements">
        <div className="mb-3 flex items-center justify-between gap-3"><h2 className="text-base font-semibold">{focusedDay ? `Finished · ${friendlyDayLabel(focusedDay)}` : 'Things you finished'}</h2>{focusedDay && <button onClick={() => { setFocusedDay(null); setShowAll(false); }} className="min-h-11 text-sm text-primary">Whole week</button>}</div>
        {visibleAchievements.length === 0 ? <p className="rounded-2xl border border-dashed p-5 text-sm text-muted-foreground">Your finished tasks will appear here.</p> : <ul className="space-y-3">{visibleAchievements.slice(0, limit).map((log) => <li key={log.id} className="rounded-2xl border bg-card p-4" data-testid="history-log-row">
          <div className="flex items-start gap-3"><CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" aria-hidden /><div className="min-w-0"><h3 className="break-words text-sm font-semibold">{log.taskTitle}</h3>{(log.actualOutcome || log.expectedOutcome) && <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-sm text-muted-foreground">{log.actualOutcome || log.expectedOutcome}</p>}<p className="mt-2 text-xs text-muted-foreground">{friendlyDayLabel(log.dateKey)}</p></div></div>
        </li>)}</ul>}
        {!showAll && visibleAchievements.length > 3 && <button data-testid="achievements-see-all" onClick={() => setShowAll(true)} className="mt-3 min-h-11 w-full rounded-xl border bg-card text-sm font-medium text-primary">See all {visibleAchievements.length}</button>}
        {showAll && visibleAchievements.length > pages * 30 && <button onClick={() => setPages((value) => value + 1)} className="mt-3 min-h-11 w-full rounded-xl border text-sm">Show more</button>}
        {showAll && <button onClick={() => { setShowAll(false); setPages(1); }} className="mt-2 min-h-11 w-full text-sm text-muted-foreground">Show fewer</button>}
      </section>

      {notes.length > 0 && <details className="rounded-2xl border bg-card p-4"><summary className="cursor-pointer text-sm font-semibold">My notes ({notes.length})</summary><ul className="mt-3 space-y-4">{notes.slice(0, pages * 30).map((note) => <li key={note.id}><p className="text-xs text-muted-foreground">{friendlyDayLabel(note.dateKey)}{note.taskTitle && ` · ${note.taskTitle}`}</p><p className="mt-1 whitespace-pre-wrap text-sm">{note.text}</p></li>)}</ul>{notes.length > pages * 30 && <button onClick={() => setPages((n) => n + 1)} className="mt-3 min-h-11 text-sm text-primary">Show more notes</button>}</details>}
      {(tracked > 0 || partial.length > 0) && <details className="rounded-2xl border bg-card p-4"><summary className="cursor-pointer text-sm font-semibold">Time and progress</summary><p className="mt-3 text-sm text-muted-foreground">{formatDuration(tracked)} recorded {focusedDay ? `on ${friendlyDayLabel(focusedDay).toLowerCase()}` : periodLabel}.</p>{partial.length > 0 && <><h3 className="mt-4 text-sm font-medium">Still working on</h3><ul className="mt-2 space-y-2">{partial.slice(0, pages * 30).map((log) => <li key={log.id} className="text-sm">{log.taskTitle}{log.actualOutcome && <p className="text-xs text-muted-foreground">{log.actualOutcome}</p>}</li>)}</ul>{partial.length > pages * 30 && <button onClick={() => setPages((n) => n + 1)} className="mt-2 min-h-11 text-sm text-primary">Show more progress</button>}</>}</details>}
    </div>
  );
}
