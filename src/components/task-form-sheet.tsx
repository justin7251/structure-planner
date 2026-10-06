'use client';

import { useMemo, useRef, useState } from 'react';
import { ChevronDown, CopyX, Palette, Star, Trash2, X } from 'lucide-react';
import {
  FullScreenModal,
  ModalContent,
  ModalDescription,
  ModalTitle,
} from '@/components/ui/full-screen-modal';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useAccentColor } from '@/components/theme-provider';
import { TaskPlanningFields, type PlanningDraft } from '@/components/task-planning-fields';
import { useAppStore } from '@/store/use-app-store';
import { toast } from 'sonner';
import { planDayLabel, parseDayKey, todayKey, tomorrowKey } from '@/lib/format';
import { ALL_DAYS, HABIT_HORIZON_DAYS, WEEKDAYS, habitRepeatLabel, nextDayKey } from '@/lib/habits';
import { TASK_COLORS, TASK_COLOR_ORDER, TASK_ICONS, iconMeta } from '@/lib/task-style';
import { cn } from '@/lib/utils';
import { tasksForDay, tasksForLater } from '@/lib/date-scope';
import type { HabitInput, Task, TaskColor } from '@/types';

const DURATION_CHIPS = [15, 30, 60];

type DayChoice = 'inbox' | 'today' | 'tomorrow' | 'pick' | 'any';
type RepeatChoice = 'none' | 'daily' | 'weekdays' | 'weekly' | 'custom';

/** Classify a repeat rule into the form's chips (custom keeps the stored days). */
function repeatChoiceOf(days: number[]): RepeatChoice {
  if (days.length === 7) return 'daily';
  if (days.length === 5 && WEEKDAYS.every((day) => days.includes(day))) return 'weekdays';
  if (days.length === 1) return 'weekly';
  return days.length === 0 ? 'none' : 'custom';
}

/** Classify a task's day/inbox state into the form's chips. */
function dayChoiceOf(key: string | null | undefined, inboxed = false): DayChoice {
  if (inboxed) return 'inbox';
  if (key == null) return 'any';
  if (key === todayKey()) return 'today';
  if (key === tomorrowKey()) return 'tomorrow';
  return 'pick';
}

export function TaskFormSheet() {
  const open = useAppStore((s) => s.taskFormOpen);
  const editingTaskId = useAppStore((s) => s.editingTaskId);
  const task = useAppStore((s) => (s.editingTaskId ? s.tasks[s.editingTaskId] : undefined));
  const datePrefill = useAppStore((s) => s.taskFormDatePrefill);
  const closeTaskForm = useAppStore((s) => s.closeTaskForm);

  return (
    <FullScreenModal open={open} onOpenChange={(o) => !o && closeTaskForm()}>
      <ModalContent
        variant="overlay"
        className="top-[min(8dvh,3rem)] max-h-[calc(100dvh-min(8dvh,3rem)-1rem)] translate-y-0 p-0"
        data-testid="task-form-sheet"
      >
        {open && (
          <TaskFormFields
            key={editingTaskId ?? 'new'}
            task={task}
            prefillDateKey={datePrefill}
            onCancel={closeTaskForm}
          />
        )}
      </ModalContent>
    </FullScreenModal>
  );
}

function TaskFormFields(
  { task, onCancel, prefillDateKey }: { task?: Task; onCancel: () => void; prefillDateKey?: string | null },
) {
  const addTask = useAppStore((s) => s.addTask);
  const updateTask = useAppStore((s) => s.updateTask);
  const deleteTask = useAppStore((s) => s.deleteTask);
  const prefill = useAppStore((s) => s.taskFormPrefill);
  const breakdown = useAppStore((s) => s.taskFormBreakdown);
  const tasks = useAppStore((s) => s.tasks);
  const logs = useAppStore((s) => s.logs);
  const habits = useAppStore((s) => s.habits);
  const createHabit = useAppStore((s) => s.createHabit);
  const updateHabit = useAppStore((s) => s.updateHabit);
  const stopHabit = useAppStore((s) => s.stopHabit);
  const linkedHabit = task?.habitId ? habits[task.habitId] : undefined;

  const isEdit = !!task;
  const [planning, setPlanning] = useState<PlanningDraft>({ planningMode: breakdown ? 'thoughtful' : task?.planningMode ?? 'quick', priority: task?.priority ?? null, outcome: task?.outcome ?? '', steps: task?.steps ?? [] });
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [title, setTitle] = useState(task?.title ?? '');
  const [detail, setDetail] = useState(task?.detail ?? '');
  const [category, setCategory] = useState(task?.category ?? '');
  const accentColor = useAccentColor((state) => state.accentColor);
  const [color, setColor] = useState<TaskColor>(task?.color ?? accentColor);
  const [iconKey, setIconKey] = useState(task?.icon ?? 'alarm');
  const [minutes, setMinutes] = useState(String(task?.expectedDurationMinutes ?? 30));
  // Start time is optional: only a timeline tap (prefill) or an edit that had
  // one turns the switch on by default.
  const [scheduled, setScheduled] = useState(isEdit ? !!task.scheduledStart : prefill != null);
  const [time, setTime] = useState(task?.scheduledStart ?? prefill ?? '09:00');
  // New tasks belong to today or the day selected in Weekly. "inbox" is
  // the stored For later state; "any" preserves legacy undated tasks.
  const initialDayKey = isEdit ? task.scheduledDateKey ?? null : prefillDateKey ?? null;
  const initialDayChoice: DayChoice = isEdit
    ? dayChoiceOf(initialDayKey, task.inboxed)
    : prefillDateKey
      ? dayChoiceOf(prefillDateKey)
      : 'today';
  const [dayChoice, setDayChoice] = useState<DayChoice>(initialDayChoice);
  const [pickedDate, setPickedDate] = useState(() =>
    initialDayChoice === 'pick' ? (initialDayKey ?? '') : ''
  );
  const [titleError, setTitleError] = useState<string | null>(null);
  const [repeat, setRepeat] = useState<RepeatChoice>(() =>
    linkedHabit ? repeatChoiceOf(linkedHabit.daysOfWeek) : 'none',
  );
  /** Which on-demand picker is open — none by default, content comes first. */
  const [panel, setPanel] = useState<'none' | 'color' | 'icon'>('none');

  const formBodyRef = useRef<HTMLDivElement>(null);
  const togglePanel = (picker: 'color' | 'icon') => {
    if (panel === picker) {
      setPanel('none');
    } else {
      setPanel(picker);
      formBodyRef.current?.scrollTo({ top: 0 });
    }
  };

  // Effective planned day for the current chip selection (Inbox = null).
  const dayKey: string | null =
    dayChoice === 'today'
      ? todayKey()
      : dayChoice === 'tomorrow'
        ? tomorrowKey()
        : dayChoice === 'pick'
          ? pickedDate || null
          : null;
  const dayIsToday = dayKey === todayKey();
  const dayLocked = !!linkedHabit && repeat !== 'none';

  const chooseDay = (choice: DayChoice) => {
    setDayChoice(choice);
    if (choice === 'inbox') setScheduled(false);
    if (choice === 'pick' && !pickedDate) setPickedDate(tomorrowKey());
  };

  // Repeating tasks need a concrete start day; switching a repeat on while
  // Inbox / "Any day" is selected moves the plan to today.
  const chooseRepeat = (next: RepeatChoice) => {
    setRepeat(next);
    if (next !== 'none' && (dayChoice === 'any' || dayChoice === 'inbox')) {
      setDayChoice('today');
    }
  };

  const meta = TASK_COLORS[color];
  const ActiveIcon = iconMeta(iconKey).Icon;

  // Duplicate guard: a task with the same title that will share this day's
  // plan. Anytime tasks (no date) appear every day, so they clash with any
  // target day. Non-blocking — the user may genuinely want two blocks.
  const duplicateTitle = useMemo(() => {
    if (isEdit) return null;
    const norm = title.trim().toLowerCase();
    if (!norm) return null;
    const candidates = dayChoice === 'inbox' ? tasksForLater(tasks, logs, todayKey()) : tasksForDay(tasks, logs, dayKey ?? todayKey());
    const clash = candidates.find(
      (t) =>
        !t.archived &&
        t.title.trim().toLowerCase() === norm,
    );
    return clash ? clash.title.trim() : null;
  }, [tasks, logs, title, dayKey, isEdit, dayChoice]);

  // Re-entry guard: a double-tap on the save button must not create the
  // task twice (the sheet closes right after, but both taps land first).
  const submittingRef = useRef(false);

  const submit = () => {
    if (submittingRef.current) return;
    const trimmed = title.trim();
    const trimmedDetail = detail.trim();
    if (planning.steps.some((s) => !s.title.trim() || (s.minutes != null && (!Number.isFinite(s.minutes) || s.minutes < 1 || s.minutes > 1440)))) {
      toast.error('Give each step a title and a valid duration, or remove the empty step.');
      return;
    }
    const mins = Math.round(Number(minutes));
    if (!trimmed) {
      setTitleError('Give the task a name');
      return;
    }
    if (!Number.isFinite(mins) || mins < 1 || mins > 24 * 60) {
      toast.error('Expected duration must be between 1 and 1440 minutes');
      return;
    }
    const repeatDays =
      repeat === 'daily'
        ? ALL_DAYS
        : repeat === 'weekdays'
          ? WEEKDAYS
          : repeat === 'weekly'
            ? [parseDayKey(dayKey ?? todayKey()).getDay()]
            : repeat === 'custom'
              ? linkedHabit?.daysOfWeek ?? null
              : null;
    // A brand-new habit starts on the selected day. Converting an existing
    // task keeps that task as the first occurrence, so materialization starts
    // the day after it (no duplicate occurrence for the same date).
    const taskDateKey = dayKey ?? todayKey();
    const startDateKey = linkedHabit
      ? linkedHabit.startDateKey
      : isEdit
        ? nextDayKey(taskDateKey)
        : taskDateKey;
    const input = {
      ...planning,
      steps: planning.steps.map((s) => ({ ...s, title: s.title.trim() })),
      title: trimmed,
      category: category.trim() ? category.trim() : null,
      detail: trimmedDetail,
      expectedDurationMinutes: mins,
      scheduledStart: scheduled && dayChoice !== 'inbox' ? time : null,
      scheduledDateKey: repeatDays ? taskDateKey : dayKey,
      // Inbox is a destination, not a side effect: leaving the Inbox chip
      // (or repeating) organises the task.
      inboxed: dayChoice === 'inbox',
      color,
      icon: iconKey,
    };
    const habitInput: HabitInput = {
      ...planning,
      steps: planning.steps.map((s) => ({ ...s, title: s.title.trim(), done: false })),
      title: trimmed,
      category: input.category,
      detail: trimmedDetail,
      expectedDurationMinutes: mins,
      scheduledStart: input.scheduledStart,
      color,
      icon: iconKey,
      daysOfWeek: repeatDays ?? [],
      startDateKey,
    };
    if (isEdit) {
      submittingRef.current = true;
      updateTask(task.id, input);
      if (repeatDays) {
        if (linkedHabit) updateHabit(linkedHabit.id, habitInput);
        else createHabit(habitInput, { linkTaskId: task.id });
        toast.success('Repeating task updated', {
          description: habitRepeatLabel(repeatDays),
        });
      } else {
        if (linkedHabit) stopHabit(linkedHabit.id);
        toast.success(
          linkedHabit ? 'Repeating stopped — tasks kept as one-offs' : 'Task updated',
        );
      }
    } else {
      submittingRef.current = true;
      if (repeatDays) {
        createHabit(habitInput);
        toast.success('Repeating task planned', {
          description: `${habitRepeatLabel(repeatDays)} · ${mins}m expected`,
        });
      } else {
        addTask(input);
        if (dayChoice === 'inbox') {
          toast.success('Saved for later');
        } else {
          const when =
            dayKey && !dayIsToday
              ? `${planDayLabel(dayKey)}${scheduled ? ` ${time}` : ''}`
              : scheduled
                ? time
                : null;
          toast.success('Task added', { description: when ?? undefined });
        }
      }
    }
    if (dayKey) useAppStore.getState().setPlannerDate(dayKey);
    useAppStore.getState().setActiveTab('week');
    onCancel();
  };

  const important = planning.priority === 'mit';

  const startTimeFields = (
    <div>
      <div className="flex min-h-11 items-center justify-between gap-3">
        <Label htmlFor="task-scheduled" className="text-sm">Choose a start time</Label>
        <Switch
          id="task-scheduled"
          checked={scheduled}
          onCheckedChange={(next) => {
            setScheduled(next);
            // Giving an Inbox task a time puts it on Today's timeline.
            if (next && dayChoice === 'inbox') setDayChoice('today');
          }}
          data-testid="task-scheduled-switch"
        />
      </div>
      {scheduled && (
        <div className="mt-1">
          <Label htmlFor="task-time" className="sr-only">Starts at</Label>
          <Input
            id="task-time"
            type="time"
            value={time}
            onChange={(event) => setTime(event.target.value)}
            data-testid="task-time-input"
          />
        </div>
      )}
    </div>
  );

  const quickDays: { id: DayChoice; label: string }[] = [
    { id: 'today', label: 'Today' },
    { id: 'tomorrow', label: 'Tomorrow' },
    { id: 'inbox', label: 'For later' },
  ];
  if (dayChoice === 'pick' && pickedDate) quickDays.push({ id: 'pick', label: planDayLabel(pickedDate) });

  return (
    <div className="flex min-h-0 flex-col">
      <div className="relative z-10 shrink-0 px-5 pb-3 pt-3" data-testid="form-header">
        <div className="flex items-center">
          <ModalTitle className="mr-auto text-xl font-semibold">{isEdit ? 'Edit task' : 'Add a task'}</ModalTitle>
          <button
            type="button"
            onClick={() => togglePanel('color')}
            aria-label="Change color"
            aria-expanded={panel === 'color'}
            aria-controls={panel === 'color' ? 'task-color-panel' : undefined}
            title="Color"
            className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-muted aria-expanded:bg-muted"
          >
            <Palette className="size-5" style={{ color: meta.hex }} aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => togglePanel('icon')}
            aria-label="Change icon"
            aria-expanded={panel === 'icon'}
            aria-controls={panel === 'icon' ? 'task-icon-panel' : undefined}
            title="Icon"
            className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-muted aria-expanded:bg-muted"
            data-testid="icon-trigger"
          >
            <ActiveIcon className="size-5 text-muted-foreground" aria-hidden />
          </button>
          <button type="button" onClick={onCancel} aria-label="Close" data-testid="form-close" className="grid size-11 shrink-0 place-items-center">
            <X className="size-5" aria-hidden />
          </button>
        </div>
        <ModalDescription className="sr-only">Name and schedule a task.</ModalDescription>
        <Label htmlFor="task-title" className="sr-only">Task title</Label>
        <div className="mt-2 flex items-center gap-2">
          <Input
            id="task-title"
            autoFocus={!isEdit}
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              setTitleError(null);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) submit();
            }}
            placeholder="Task name"
            className="h-12 min-w-0"
            aria-invalid={!!titleError}
            aria-describedby={titleError ? 'task-title-error' : undefined}
            data-testid="task-title-input"
          />
          <button
            type="button"
            aria-label="Important"
            aria-pressed={important}
            title={important ? 'Remove importance' : 'Mark important'}
            onClick={() => setPlanning((current) => ({
              ...current,
              priority: current.priority === 'mit' ? null : 'mit',
            }))}
            className="grid size-11 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted aria-pressed:bg-amber-500/10 aria-pressed:text-amber-700 dark:aria-pressed:text-amber-400"
            data-testid="importance-toggle"
          >
            <Star className={cn('size-5', important && 'fill-current')} aria-hidden />
          </button>
        </div>
        {titleError && <p id="task-title-error" role="alert" className="mt-2 text-sm text-destructive">{titleError}</p>}
      </div>

      <div ref={formBodyRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-5 pb-2">
        {panel === 'color' && (
          <div id="task-color-panel" data-testid="color-panel">
            <div className="flex items-center justify-between">
              <Label className="text-xs uppercase tracking-wide text-muted-foreground">Color</Label>
              <button
                type="button"
                onClick={() => setPanel('none')}
                className="text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                data-testid="color-panel-done"
              >
                Done
              </button>
            </div>
            <div className="mt-2 flex flex-wrap gap-2.5" data-testid="color-picker">
              {TASK_COLOR_ORDER.map((key) => (
                <button
                  type="button"
                  key={key}
                  onClick={() => setColor(key)}
                  aria-label={TASK_COLORS[key].label}
                  aria-pressed={color === key}
                  className={cn(
                    'size-8 rounded-full transition-transform',
                    color === key ? 'scale-110 ring-2 ring-foreground/70 ring-offset-2 ring-offset-background' : 'active:scale-95'
                  )}
                  style={{ backgroundColor: TASK_COLORS[key].hex }}
                />
              ))}
            </div>
          </div>
        )}

        {panel === 'icon' && (
          <div id="task-icon-panel" data-testid="icon-panel">
            <div className="flex items-center justify-between">
              <Label className="text-xs uppercase tracking-wide text-muted-foreground">Icon</Label>
              <button
                type="button"
                onClick={() => setPanel('none')}
                className="text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                data-testid="icon-panel-done"
              >
                Done
              </button>
            </div>
            <div className="mt-2 grid max-h-[168px] grid-cols-[repeat(auto-fill,minmax(2.5rem,1fr))] gap-2 overflow-y-auto pr-1" data-testid="icon-picker">
              {TASK_ICONS.map(({ key, Icon, label }) => {
                const selected = key === iconKey;
                return (
                  <button
                    type="button"
                    key={key}
                    onClick={() => setIconKey(key)}
                    aria-label={label}
                    aria-pressed={selected}
                    className={cn(
                      'grid size-10 place-items-center rounded-full transition-colors',
                      selected ? 'text-white' : 'bg-muted text-muted-foreground hover:bg-muted/70'
                    )}
                    style={selected ? { backgroundColor: meta.hex } : undefined}
                  >
                    <Icon className="size-4.5" aria-hidden />
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <div className="flex flex-wrap gap-2" aria-label="When to do it">
          {quickDays.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => chooseDay(id)}
              disabled={dayLocked || (id === 'inbox' && repeat !== 'none')}
              aria-pressed={dayChoice === id}
              className={cn(
                'min-h-11 rounded-lg px-3 text-sm font-medium disabled:opacity-50',
                dayChoice === id ? 'bg-primary/10 text-primary' : 'bg-muted/50 text-muted-foreground hover:bg-muted',
              )}
              data-testid={id === 'pick' ? undefined : `day-chip-${id}`}
            >
              {label}
            </button>
          ))}
        </div>
        {startTimeFields}
        <div className="flex items-center gap-2">
          <Label htmlFor="block-minutes" className="mr-auto">Duration</Label>
          <div className="flex shrink-0 items-center rounded-lg border border-input has-[input:focus-visible]:ring-1 has-[input:focus-visible]:ring-ring/50" role="group" aria-label="Duration controls">
            <input
              id="block-minutes"
              aria-label="Duration in minutes"
              type="number"
              inputMode="numeric"
              min={1}
              max={1440}
              value={minutes}
              onChange={(event) => setMinutes(event.target.value)}
              className="h-10 w-12 rounded-l-lg bg-transparent pl-2 pr-0 text-right text-base tabular-nums outline-none md:text-sm [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            />
            <span className="pl-1 pr-2 text-sm text-muted-foreground" aria-hidden>min</span>
            <details className="group relative">
              <summary
                aria-label="Duration presets"
                title="Duration presets"
                className="grid size-10 cursor-pointer list-none place-items-center rounded-r-lg text-muted-foreground hover:bg-muted group-open:bg-muted [&::-webkit-details-marker]:hidden"
              >
                <ChevronDown className="size-4 group-open:rotate-180" aria-hidden />
              </summary>
              <div className="absolute right-0 top-full z-10 mt-1 w-32 rounded-lg border bg-popover p-1 text-popover-foreground shadow-md">
                {DURATION_CHIPS.map((duration) => (
                  <button
                    key={duration}
                    type="button"
                    onClick={(event) => {
                      setMinutes(String(duration));
                      const menu = event.currentTarget.closest('details');
                      if (menu) {
                        menu.open = false;
                        menu.querySelector('summary')?.focus();
                      }
                    }}
                    aria-pressed={Number(minutes) === duration}
                    className="min-h-10 w-full rounded-md px-2 text-left text-sm hover:bg-muted aria-pressed:font-semibold"
                  >
                    {duration === 60 ? '1 hour' : `${duration} min`}
                  </button>
                ))}
              </div>
            </details>
          </div>
        </div>
        <TaskPlanningFields value={planning} onChange={setPlanning} minutes={Number(minutes)} title={title} />

        <details
          className="group border-t"
          onToggle={(event) => setOptionsOpen(event.currentTarget.open)}
          data-testid="task-more-options"
        >
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
            More options
            <ChevronDown className="size-4 text-muted-foreground group-open:rotate-180" aria-hidden />
          </summary>
          <div className="space-y-4 pb-3 pt-1">
            <div className="flex items-center gap-2" data-testid="day-chips">
              <button
                type="button"
                onClick={() => chooseDay('pick')}
                disabled={dayLocked}
                aria-pressed={dayChoice === 'pick'}
                aria-controls={dayChoice === 'pick' ? 'task-date' : undefined}
                className="min-h-10 shrink-0 rounded-lg border px-2.5 text-sm aria-pressed:border-primary aria-pressed:text-primary disabled:opacity-50"
                data-testid="day-chip-pick"
              >
                Pick a date
              </button>
              {dayChoice === 'pick' && (
                <Input
                  id="task-date"
                  type="date"
                  value={pickedDate}
                  onChange={(event) => setPickedDate(event.target.value || tomorrowKey())}
                  disabled={dayLocked}
                  aria-label="Task date"
                  className="h-10 w-0 min-w-0 flex-1 px-2"
                  data-testid="day-date-input"
                />
              )}
            </div>
            <div>
              <p className="text-sm font-medium">Repeat</p>
              <div className="mt-2 flex flex-wrap gap-1.5" data-testid="repeat-chips">
                {([
                  { id: 'none', label: 'Once' },
                  { id: 'daily', label: 'Every day' },
                  { id: 'weekdays', label: 'Weekdays' },
                  { id: 'weekly', label: 'Weekly' },
                ] as Array<{ id: RepeatChoice; label: string }>).map(({ id, label }) => {
                  const selected = repeat === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => chooseRepeat(id)}
                      aria-pressed={selected}
                      className={cn(
                        'rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors',
                        selected ? 'text-white' : 'border-border text-muted-foreground hover:bg-muted/60'
                      )}
                      style={selected ? { backgroundColor: meta.hex, borderColor: meta.hex } : undefined}
                      data-testid={`repeat-chip-${id}`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              {repeat !== 'none' && (
                <p className="mt-2 text-[11px] leading-snug text-muted-foreground">
                  {repeat === 'daily'
                    ? 'Every day.'
                    : repeat === 'weekdays'
                      ? 'Monday to Friday.'
                      : `${habitRepeatLabel(
                          repeat === 'weekly'
                            ? [parseDayKey(dayKey ?? todayKey()).getDay()]
                            : linkedHabit?.daysOfWeek ?? [],
                        )}.`}{' '}
                  Occurrences are planned {HABIT_HORIZON_DAYS} days ahead; future edits update
                  them.
                </p>
              )}
              {linkedHabit && repeat !== 'none' && (
                <button
                  type="button"
                  onClick={() => setRepeat('none')}
                  className="mt-2 text-[11px] font-semibold text-destructive transition-colors hover:underline"
                  data-testid="repeat-stop"
                >
                  Stop repeating (keep tasks as one-offs)
                </button>
              )}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="task-detail">Details</Label>
              <Textarea
                id="task-detail"
                value={detail}
                onChange={(event) => setDetail(event.target.value)}
                rows={2}
                data-testid="task-detail-input"
                className="max-h-[168px] min-h-[76px] resize-none overflow-y-auto"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="task-category">Category</Label>
              <Input id="task-category" value={category} onChange={(event) => setCategory(event.target.value)} />
            </div>
          </div>
        </details>
      </div>

      <div className="shrink-0 border-t bg-background px-5 pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-3">
        {duplicateTitle && (optionsOpen || planning.planningMode === 'thoughtful' || prefill != null) && (
          <div
            data-testid="form-duplicate-warning"
            className="mb-2 flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[13px] leading-snug text-amber-700 dark:text-amber-400"
          >
            <CopyX className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>“{duplicateTitle}” already exists on this day's plan. Saving will create a second copy.</span>
          </div>
        )}
        <div className="flex gap-2">
          {isEdit && (
            <button
              type="button"
              onClick={() => {
                deleteTask(task.id);
                toast.success(
                  task.habitId ? "Occurrence deleted — it won't be recreated" : 'Task deleted',
                );
                onCancel();
              }}
              className="grid size-12 shrink-0 place-items-center rounded-xl border border-destructive/30 text-destructive transition-colors hover:bg-destructive/10"
              aria-label="Delete task"
              data-testid="task-delete"
            >
              <Trash2 className="size-4" aria-hidden />
            </button>
          )}
          <button
            type="button"
            onClick={submit}
            disabled={!title.trim()}
            className="min-h-12 w-full rounded-xl bg-primary px-4 font-semibold text-primary-foreground disabled:opacity-40"
            data-testid="task-submit"
          >
            {isEdit ? 'Save changes' : 'Add task'}
          </button>
        </div>
      </div>
    </div>
  );
}
