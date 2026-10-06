'use client';

import { useMemo, useRef, useState } from 'react';
import { CalendarPlus, CalendarRange, ChevronRight, Inbox, Play, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { useAppStore, selectInboxTasks } from '@/store/use-app-store';
import { formatDuration } from '@/lib/format';
import { iconMeta, taskColorMeta } from '@/lib/task-style';
import { cn } from '@/lib/utils';
import type { Task } from '@/types';

/**
 * Inbox — capture first, organise later.
 *
 * A task only needs a title to exist. It lands here with no day and no
 * start time, stays off Today's timeline, and leaves the Inbox the moment
 * the user schedules it or starts working. This is the dedicated capture
 * screen; Today stays focused on execution.
 */
export function InboxView() {
  const tasksRecord = useAppStore((s) => s.tasks);
  const tasks = useMemo(() => selectInboxTasks(tasksRecord), [tasksRecord]);
  const captureInboxTask = useAppStore((s) => s.captureInboxTask);
  const scheduleInboxTask = useAppStore((s) => s.scheduleInboxTask);
  const openTaskActions = useAppStore((s) => s.openTaskActions);
  const setActiveTab = useAppStore((s) => s.setActiveTab);

  const [title, setTitle] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const capture = () => {
    if (!captureInboxTask(title)) return;
    setTitle('');
    // Keep the field ready for the next thought — capture happens in bursts.
    inputRef.current?.focus();
  };

  const start = (task: Task) => {
    if (!useAppStore.getState().startTimer(task.id)) {
      toast.warning('A timer is already running', {
        description: 'Finish or abandon the current timer first.',
      });
    }
  };

  return (
    <div className="px-4 pt-5" data-testid="inbox-view">
      <header className="mb-4">
        <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Capture</p>
        <h1 className="mt-0.5 text-2xl font-bold tracking-tight">Inbox</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Capture now — organise later. Only a title is required.
        </p>
      </header>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          capture();
        }}
        className="flex items-center gap-2"
      >
        <label htmlFor="inbox-capture" className="sr-only">
          Capture a task
        </label>
        <input
          ref={inputRef}
          id="inbox-capture"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Capture a task…"
          autoComplete="off"
          data-testid="inbox-input"
          className="h-11 min-w-0 flex-1 rounded-xl border bg-card px-3 text-sm outline-none transition-colors placeholder:text-muted-foreground focus:border-primary/50"
        />
        <button
          type="submit"
          disabled={!title.trim()}
          aria-label="Add to Inbox"
          data-testid="inbox-add"
          className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground transition-transform active:scale-95 disabled:opacity-40"
        >
          <Plus className="size-5" strokeWidth={2.5} aria-hidden />
        </button>
      </form>

      <div className="mt-5 flex items-baseline justify-between px-1">
        <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          <Inbox className="size-3.5" aria-hidden />
          {tasks.length === 0 ? 'Nothing captured' : `${tasks.length} captured`}
        </h2>
        <span className="text-[11px] text-muted-foreground">No dates yet</span>
      </div>

      {tasks.length === 0 ? (
        <div className="mt-2 rounded-2xl border border-dashed px-5 py-8 text-center">
          <Inbox className="mx-auto size-6 text-muted-foreground/60" aria-hidden />
          <p className="mt-2 text-sm font-medium">Inbox is clear</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Capture a thought above, then schedule it when you&apos;re ready.
          </p>
        </div>
      ) : (
        <ul className="mt-2 flex flex-col gap-1.5" data-testid="inbox-list">
          {tasks.map((task) => (
            <InboxRow
              key={task.id}
              task={task}
              onOpen={() => openTaskActions(task.id)}
              onToday={() => {
                scheduleInboxTask(task.id);
                toast.success('Scheduled for today');
              }}
              onStart={() => start(task)}
            />
          ))}
        </ul>
      )}

      <button
        onClick={() => setActiveTab('week')}
        className="mt-5 flex w-full items-center justify-between rounded-xl border bg-card px-3.5 py-3 text-left transition-colors hover:bg-muted/40"
        data-testid="inbox-open-week"
      >
        <span className="flex items-center gap-2 text-sm font-semibold">
          <CalendarRange className="size-4 text-primary" aria-hidden />
          Plan these in your week
        </span>
        <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
      </button>
      <p className="mt-2 px-1 text-xs text-muted-foreground">
        Scheduling a task removes it from Inbox. Use the calendar button for today, or open a
        task for tomorrow or another date.
      </p>
    </div>
  );
}

function InboxRow({
  task,
  onOpen,
  onToday,
  onStart,
}: {
  task: Task;
  onOpen: () => void;
  onToday: () => void;
  onStart: () => void;
}) {
  const meta = taskColorMeta(task.color);
  const { Icon } = iconMeta(task.icon);

  return (
    <li className="flex items-center gap-2 rounded-xl border bg-card py-1.5 pl-2.5 pr-1.5">
      <button
        onClick={onOpen}
        className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg py-0.5 text-left"
        data-testid={`inbox-task-${task.id}`}
      >
        <span
          className="grid size-8 shrink-0 place-items-center rounded-full text-white"
          style={{ backgroundColor: meta.hex }}
          aria-hidden
        >
          <Icon className="size-3.5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold leading-tight">{task.title}</span>
          <span className="mt-0.5 block text-[11px] tabular-nums text-muted-foreground">
            No date · {formatDuration(task.expectedDurationMinutes * 60)} estimate
            {task.detail ? ' · has details' : ''}
          </span>
        </span>
      </button>
      <div className="flex shrink-0 items-center gap-1">
        <button
          onClick={onToday}
          aria-label={`Schedule "${task.title}" for today`}
          title="Schedule for today"
          data-testid={`inbox-today-${task.id}`}
          className="grid size-9 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-95"
        >
          <CalendarPlus className="size-4" aria-hidden />
        </button>
        <button
          onClick={onStart}
          aria-label={`Start "${task.title}"`}
          title="Start working"
          data-testid={`inbox-start-${task.id}`}
          className={cn(
            'grid size-9 place-items-center rounded-lg text-white transition-transform active:scale-95',
          )}
          style={{ backgroundColor: meta.hex }}
        >
          <Play className="size-4 fill-current" aria-hidden />
        </button>
      </div>
    </li>
  );
}
