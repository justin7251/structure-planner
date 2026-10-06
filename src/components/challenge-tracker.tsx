'use client';

import { useState, type ReactNode } from 'react';
import { Check, Flame, Pencil, Plus, Target, Trash2, Trophy, type LucideIcon } from 'lucide-react';
import { toast } from 'sonner';
import { useAppStore } from '@/store/use-app-store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import {
  CHALLENGE_GOAL_PROMPT,
  CHALLENGE_LENGTH_DAYS,
  CHALLENGE_THING_COUNT,
  DEFAULT_CHALLENGE_TITLE,
  canToggleDay,
  challengeDayIndex,
  challengeDayKey,
  challengeDayProgress,
  challengeStats,
  findActiveChallenge,
  isChallengeLocked,
} from '@/lib/challenge';
import { friendlyDayLabel, todayKey } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Challenge } from '@/types';

const THING_PLACEHOLDERS = [
  'First daily task',
  'Second daily task',
  'Third daily task',
];

/**
 * "3 Small Things You Must Complete Every Day" — a 30-day challenge tracker.
 *
 * One goal plus three fixed daily must-dos. The window is derived from the
 * start date; `days` only stores days with at least one tick. Any past day
 * inside the window can be back-filled by tapping it in the grid. The three
 * things lock after the first check-in so the streak always means the same
 * three actions.
 */
export function ChallengeTracker() {
  const challenges = useAppStore((s) => s.challenges);
  const active = findActiveChallenge(challenges);
  const [creating, setCreating] = useState(false);

  if (creating || !active) {
    return (
      <CreateChallengeForm
        replacing={Boolean(active)}
        onCancel={active ? () => setCreating(false) : undefined}
        onDone={() => setCreating(false)}
      />
    );
  }

  return <ActiveChallenge challenge={active} onNew={() => setCreating(true)} />;
}

function SectionShell({ children }: { children: ReactNode }) {
  return (
    <section
      className="rounded-2xl border bg-card p-4 shadow-sm"
      aria-label="30-day challenge"
      data-testid="challenge-tracker"
    >
      {children}
    </section>
  );
}

function SectionHeading({ subtitle }: { subtitle: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
        <Target className="size-4" aria-hidden />
      </span>
      <div className="min-w-0">
        <h2 className="text-sm font-bold leading-tight">{DEFAULT_CHALLENGE_TITLE}</h2>
        <p className="text-[11px] text-muted-foreground">{subtitle}</p>
      </div>
    </div>
  );
}

function CreateChallengeForm({
  replacing,
  onDone,
  onCancel,
}: {
  replacing: boolean;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const createChallenge = useAppStore((s) => s.createChallenge);
  const [goal, setGoal] = useState('');
  const [things, setThings] = useState<string[]>(() =>
    Array.from({ length: CHALLENGE_THING_COUNT }, () => ''),
  );

  const canSubmit = goal.trim().length > 0 && things.every((t) => t.trim().length > 0);

  const submit = () => {
    if (!canSubmit) return;
    createChallenge({
      goal: goal.trim(),
      things: things.map((t) => t.trim()) as [string, string, string],
    });
    toast.success('Challenge started', {
      description: 'Day 1 is today — check off your three things before the day ends.',
    });
    onDone();
  };

  return (
    <SectionShell>
      <SectionHeading subtitle={`${CHALLENGE_LENGTH_DAYS}-day progress tracker`} />

      {replacing && (
        <p className="mt-3 rounded-lg bg-muted/60 px-3 py-2 text-[11px] text-muted-foreground">
          Starting a new challenge archives your current one — its history stays saved.
        </p>
      )}

      <div className="mt-4 space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="challenge-goal">{CHALLENGE_GOAL_PROMPT}</Label>
          <Textarea
            id="challenge-goal"
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            placeholder="Your goal"
            rows={2}
            maxLength={240}
            data-testid="challenge-goal"
          />
        </div>

        <div className="space-y-2">
          <Label>Your three daily things</Label>
          {things.map((thing, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-muted text-[11px] font-bold text-muted-foreground">
                {i + 1}
              </span>
              <Input
                value={thing}
                onChange={(e) =>
                  setThings((prev) => prev.map((t, j) => (j === i ? e.target.value : t)))
                }
                placeholder={THING_PLACEHOLDERS[i]}
                maxLength={80}
                aria-label={`Daily thing ${i + 1}`}
                data-testid={`challenge-thing-${i}`}
              />
            </div>
          ))}
          <p className="text-[11px] text-muted-foreground">
            Each thing becomes a daily task on your timeline for all 30 days. They lock after your
            first check-in so every perfect day means the same three things.
          </p>
        </div>
      </div>

      <div className="mt-4 flex gap-2">
        <Button
          className="flex-1 rounded-xl"
          disabled={!canSubmit}
          onClick={submit}
          data-testid="challenge-start"
        >
          Start 30-day challenge
        </Button>
        {onCancel && (
          <Button variant="ghost" className="rounded-xl" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </SectionShell>
  );
}

function ActiveChallenge({ challenge, onNew }: { challenge: Challenge; onNew: () => void }) {
  const toggleThing = useAppStore((s) => s.toggleChallengeThing);
  const deleteChallenge = useAppStore((s) => s.deleteChallenge);
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  const today = todayKey();
  const stats = challengeStats(challenge, today);
  const todayIndex = challengeDayIndex(challenge, today);

  const selectedDay =
    pickedDay && canToggleDay(challenge, pickedDay, today)
      ? pickedDay
      : todayIndex != null
        ? today
        : challengeDayKey(challenge, challenge.lengthDays - 1);
  const selectedThings = challenge.days[selectedDay] ?? challenge.things.map(() => false);
  const selectedProgress = challengeDayProgress(challenge, selectedDay);

  if (editing) {
    return <EditChallengeForm challenge={challenge} onDone={() => setEditing(false)} />;
  }

  return (
    <SectionShell>
      <div className="flex items-start justify-between gap-2">
        <SectionHeading
          subtitle={
            stats.finished
              ? 'Challenge complete'
              : `Day ${stats.dayNumber} of ${challenge.lengthDays}`
          }
        />
        <Button
          variant="ghost"
          size="sm"
          className="h-8 shrink-0 rounded-lg text-xs text-muted-foreground hover:text-foreground"
          onClick={() => setEditing(true)}
          data-testid="challenge-edit"
        >
          <Pencil className="size-3.5" aria-hidden />
          Edit
        </Button>
      </div>

      <div className="mt-3 rounded-xl bg-muted/50 px-3 py-2.5">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          Goal
        </p>
        <p className="mt-0.5 text-sm">{challenge.goal}</p>
      </div>

      <div className="mt-4">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {friendlyDayLabel(selectedDay)} · {selectedProgress}/{CHALLENGE_THING_COUNT}
          </p>
          {todayIndex != null && selectedDay !== today && (
            <button
              onClick={() => setPickedDay(null)}
              className="text-[11px] font-semibold text-primary"
            >
              Back to today
            </button>
          )}
        </div>
        <ul className="flex flex-col gap-1.5">
          {challenge.things.map((thing, i) => {
            const done = Boolean(selectedThings[i]);
            return (
              <li key={i}>
                <button
                  onClick={() => toggleThing(challenge.id, i, selectedDay)}
                  aria-pressed={done}
                  data-testid={`challenge-toggle-${i}`}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors',
                    done
                      ? 'border-primary/40 bg-primary/10'
                      : 'border-border bg-background hover:bg-muted/40',
                  )}
                >
                  <span
                    className={cn(
                      'grid size-6 shrink-0 place-items-center rounded-full border transition-colors',
                      done
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-muted-foreground/40 text-transparent',
                    )}
                  >
                    <Check className="size-3.5" aria-hidden />
                  </span>
                  <span className={cn('text-sm', done ? 'font-medium' : 'font-normal')}>
                    {thing}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-[11px] text-muted-foreground">
          Each thing is also a task on your timeline — completing it checks the box here.
        </p>
      </div>

      <div className="mt-4">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            30 days
          </p>
          <p className="text-[11px] tabular-nums text-muted-foreground">
            {stats.daysLeft === 0 ? 'Done' : `${stats.daysLeft} left`}
          </p>
        </div>
        <div className="grid grid-cols-10 gap-1.5" role="grid" aria-label="Challenge days">
          {Array.from({ length: challenge.lengthDays }, (_, i) => {
            const key = challengeDayKey(challenge, i);
            const progress = challengeDayProgress(challenge, key);
            const future = key > today;
            const full = progress >= CHALLENGE_THING_COUNT;
            const partial = progress > 0 && !full;
            const isSelected = key === selectedDay;
            const isToday = key === today;
            return (
              <button
                key={key}
                role="gridcell"
                disabled={future}
                onClick={() => setPickedDay(key)}
                aria-selected={isSelected}
                aria-label={`Day ${i + 1}${
                  full ? ', complete' : partial ? `, ${progress} of 3` : ', not started'
                }${future ? ', upcoming' : ''}`}
                className={cn(
                  'grid aspect-square place-items-center rounded-md text-[10px] font-semibold tabular-nums transition-colors',
                  future && 'cursor-default bg-muted/40 text-muted-foreground/40',
                  !future && full && 'bg-primary text-primary-foreground',
                  !future && partial && 'bg-primary/25 text-primary',
                  !future && !full && !partial && 'bg-muted text-muted-foreground hover:bg-muted/70',
                  isToday && !isSelected && 'outline outline-1 outline-primary/50',
                  isSelected && 'ring-2 ring-ring ring-offset-1 ring-offset-background',
                )}
              >
                {i + 1}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2">
        <Stat icon={Flame} label="Streak" value={stats.currentStreak} />
        <Stat icon={Trophy} label="Perfect days" value={stats.completedDays} />
        <Stat icon={Check} label="Ticks" value={stats.ticks} />
      </div>

      <div className="mt-4 flex items-center justify-between gap-2">
        <Button
          variant="outline"
          size="sm"
          className="rounded-lg text-xs"
          onClick={onNew}
          data-testid="challenge-new"
        >
          <Plus className="size-3.5" aria-hidden />
          New challenge
        </Button>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="rounded-lg text-xs text-muted-foreground hover:text-destructive"
              data-testid="challenge-delete"
            >
              <Trash2 className="size-3.5" aria-hidden />
              Delete
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete this challenge?</AlertDialogTitle>
              <AlertDialogDescription>
                This removes the challenge and its 30-day history from this device and your synced
                account. This can&apos;t be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  deleteChallenge(challenge.id);
                  toast.success('Challenge deleted');
                }}
              >
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </SectionShell>
  );
}

function EditChallengeForm({ challenge, onDone }: { challenge: Challenge; onDone: () => void }) {
  const updateChallenge = useAppStore((s) => s.updateChallenge);
  const [title, setTitle] = useState(challenge.title);
  const [goal, setGoal] = useState(challenge.goal);
  const [things, setThings] = useState<string[]>(() => [...challenge.things]);
  const locked = isChallengeLocked(challenge);

  const canSave = goal.trim().length > 0 && (locked || things.every((t) => t.trim().length > 0));

  const save = () => {
    if (!canSave) return;
    updateChallenge(challenge.id, {
      title,
      goal,
      things: locked ? undefined : (things.map((t) => t.trim()) as [string, string, string]),
    });
    toast.success('Challenge updated');
    onDone();
  };

  return (
    <SectionShell>
      <SectionHeading subtitle="Edit your challenge" />

      <div className="mt-4 space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="challenge-title">Title</Label>
          <Input
            id="challenge-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={80}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="challenge-goal-edit">{CHALLENGE_GOAL_PROMPT}</Label>
          <Textarea
            id="challenge-goal-edit"
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            rows={2}
            maxLength={240}
          />
        </div>

        <div className="space-y-2">
          <Label>Your three daily things</Label>
          {things.map((thing, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-muted text-[11px] font-bold text-muted-foreground">
                {i + 1}
              </span>
              <Input
                value={thing}
                onChange={(e) =>
                  setThings((prev) => prev.map((t, j) => (j === i ? e.target.value : t)))
                }
                maxLength={80}
                disabled={locked}
                aria-label={`Daily thing ${i + 1}`}
              />
            </div>
          ))}
          <p className="text-[11px] text-muted-foreground">
            {locked
              ? 'Locked after your first check-in — the three things stay fixed for the whole challenge.'
              : 'These lock after your first check-in.'}
          </p>
        </div>
      </div>

      <div className="mt-4 flex gap-2">
        <Button className="flex-1 rounded-xl" disabled={!canSave} onClick={save}>
          Save changes
        </Button>
        <Button variant="ghost" className="rounded-xl" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </SectionShell>
  );
}

function Stat({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: number }) {
  return (
    <div className="rounded-xl bg-muted/50 px-2 py-2 text-center">
      <Icon className="mx-auto size-3.5 text-muted-foreground" aria-hidden />
      <p className="mt-0.5 text-base font-bold tabular-nums leading-none">{value}</p>
      <p className="mt-0.5 text-[10px] text-muted-foreground">{label}</p>
    </div>
  );
}
