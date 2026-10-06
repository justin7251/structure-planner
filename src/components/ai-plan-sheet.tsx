'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronLeft,
  Loader2,
  Sparkles,
  Square,
  SquareCheck,
  X,
} from 'lucide-react';
import {
  FullScreenModal,
  ModalContent,
  ModalDescription,
  ModalTitle,
} from '@/components/ui/full-screen-modal';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useAppStore } from '@/store/use-app-store';
import { toast } from 'sonner';
import { formatDuration, planDayLabel } from '@/lib/format';
import { iconMeta, taskColorMeta } from '@/lib/task-style';
import { cn } from '@/lib/utils';
import { ReviewError, type GeneratedPlan, type PlanTaskDraft } from '@/lib/ai/provider';
import { planTasksToInputs, requestPlan } from '@/lib/ai/plan-client';
import { getApiKey } from '@/lib/ai/review-client';

type Phase = 'input' | 'loading' | 'preview' | 'error';

/**
 * AI plan builder — turns a plain-language goal into scheduled tasks.
 *
 * Three honest states, no magic: the goal is described, the model returns
 * a validated plan, and nothing enters the calendar until the user taps
 * Add. Every generated task is shown with its day, scope, and length, and
 * can be unticked before it is created. Adding is one batch store write.
 */
export function AiPlanSheet() {
  const open = useAppStore((s) => s.aiPlanOpen);
  const closeAiPlan = useAppStore((s) => s.closeAiPlan);

  return (
    <FullScreenModal open={open} onOpenChange={(o) => !o && closeAiPlan()}>
      <ModalContent variant="overlay" className="h-[min(44rem,calc(100dvh-2rem))]" data-testid="ai-plan-sheet">
        {open && <AiPlanFields onClose={closeAiPlan} />}
      </ModalContent>
    </FullScreenModal>
  );
}

function AiPlanFields({ onClose }: { onClose: () => void }) {
  const aiEnabled = useAppStore((s) => s.aiEnabled);
  const setAiEnabled = useAppStore((s) => s.setAiEnabled);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const addTasks = useAppStore((s) => s.addTasks);

  const [goal, setGoal] = useState('');
  const [phase, setPhase] = useState<Phase>('input');
  const [plan, setPlan] = useState<GeneratedPlan | null>(null);
  const [checked, setChecked] = useState<boolean[]>([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [canRetry, setCanRetry] = useState(true);
  const [elapsed, setElapsed] = useState(0);

  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  // Loading clock — a silent wait is the worst kind; show it moving.
  useEffect(() => {
    if (phase !== 'loading') return;
    const id = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  const hasKey = getApiKey().length > 0;
  const online = typeof navigator === 'undefined' ? true : navigator.onLine;
  const setupNeeded = !aiEnabled || !hasKey;

  const openSettings = () => {
    onClose();
    setActiveTab('settings');
  };

  const generate = async () => {
    const trimmed = goal.trim();
    if (!trimmed) return;
    setElapsed(0);
    setPhase('loading');
    setErrorMsg('');
    try {
      const result = await requestPlan(trimmed);
      if (!aliveRef.current) return;
      setPlan(result);
      setChecked(result.tasks.map(() => true));
      setPhase('preview');
    } catch (err) {
      if (!aliveRef.current) return;
      const message =
        err instanceof ReviewError ? err.message : 'Something went wrong. Try again.';
      const code = err instanceof ReviewError ? err.code : 'provider';
      setErrorMsg(message);
      setCanRetry(
        code !== 'config' &&
          code !== 'auth' &&
          !message.toLowerCase().includes("today's ai limit"),
      );
      setPhase('error');
    }
  };

  const checkedCount = checked.filter(Boolean).length;
  const toggleAll = (on: boolean) => setChecked((c) => c.map(() => on));
  const toggleOne = (i: number) =>
    setChecked((c) => c.map((v, idx) => (idx === i ? !v : v)));

  const addToPlan = () => {
    if (!plan) return;
    const chosen = plan.tasks.filter((_, i) => checked[i]);
    if (chosen.length === 0) return;
    addTasks(planTasksToInputs(chosen));
    toast.success(`${chosen.length} ${chosen.length === 1 ? 'task' : 'tasks'} added`, {
      description: `From "${plan.planTitle}" — find the tasks in Weekly.`,
    });
    onClose();
  };

  const startOver = () => {
    setPlan(null);
    setChecked([]);
    setErrorMsg('');
    setPhase('input');
  };

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col">
      <ModalTitle className="sr-only">Plan with AI</ModalTitle>
      <ModalDescription className="sr-only">
        Describe a goal and turn it into scheduled tasks
      </ModalDescription>

      {/* Header */}
      <div className="flex shrink-0 items-center justify-between px-4 pb-2 pt-[max(env(safe-area-inset-top),0.75rem)]">
        <div className="mx-auto flex w-full max-w-md items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="grid size-8 place-items-center rounded-full bg-primary/10">
              <Sparkles className="size-4 text-primary" aria-hidden />
            </span>
            <h2 className="text-[15px] font-semibold">Plan with AI</h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="grid size-8 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            data-testid="ai-plan-close"
          >
            <X className="size-4" />
          </button>
        </div>
      </div>

      <div className="mx-auto min-h-0 w-full max-w-md flex-1 overflow-y-auto overscroll-contain px-4 pb-4 pt-1">
        {setupNeeded ? (
          <SetupCard
            onSettings={openSettings}
            onEnable={() => setAiEnabled(true)}
            aiEnabled={aiEnabled}
            hasKey={hasKey}
          />
        ) : phase === 'loading' ? (
          <LoadingCard elapsed={elapsed} />
        ) : phase === 'error' ? (
          <ErrorCard
            message={errorMsg}
            canRetry={canRetry}
            onRetry={() => void generate()}
            onSettings={openSettings}
            onClose={onClose}
          />
        ) : phase === 'preview' && plan ? (
          <PlanPreview plan={plan} checked={checked} onToggle={toggleOne} onToggleAll={toggleAll} onStartOver={startOver} />
        ) : (
          <GoalInput
            goal={goal}
            setGoal={setGoal}
            online={online}
            onGenerate={() => void generate()}
          />
        )}
      </div>

      {/* Pinned footer — the primary action per phase */}
      {!setupNeeded && phase !== 'loading' && (
        <div className="shrink-0 border-t bg-background px-4 pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-3">
          <div className="mx-auto w-full max-w-md">
            {phase === 'input' && (
              <Button
                className="h-12 w-full rounded-xl text-[15px] font-bold"
                disabled={!goal.trim() || !online}
                onClick={() => void generate()}
                data-testid="ai-plan-generate"
              >
                <Sparkles className="size-4" aria-hidden />
                Generate plan
              </Button>
            )}
            {phase === 'preview' && plan && (
              <>
                <Button
                  className="h-12 w-full rounded-xl text-[15px] font-bold"
                  disabled={checkedCount === 0}
                  onClick={addToPlan}
                  data-testid="ai-plan-add"
                >
                  <Check className="size-4" aria-hidden />
                  Add {checkedCount === 0 ? 'tasks' : checkedCount}{' '}
                  {checkedCount === 1 ? 'task' : 'tasks'} to plan
                </Button>
                <button
                  onClick={startOver}
                  className="mt-2 flex h-10 w-full items-center justify-center gap-1 rounded-xl text-sm font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
                  data-testid="ai-plan-start-over"
                >
                  <ChevronLeft className="size-4" aria-hidden />
                  Start over
                </button>
              </>
            )}
            {phase === 'error' && canRetry && (
              <Button
                className="h-11 w-full rounded-xl"
                onClick={() => void generate()}
                data-testid="ai-plan-retry"
              >
                Try again
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function SetupCard({
  onSettings,
  onEnable,
  aiEnabled,
  hasKey,
}: {
  onSettings: () => void;
  onEnable: () => void;
  aiEnabled: boolean;
  hasKey: boolean;
}) {
  // A saved key is the expensive part of setup; when it is already there the
  // only thing missing is the opt-in switch, so ask for that instead of
  // telling the user to "add a key" they already have.
  const keyReady = hasKey && !aiEnabled;

  return (
    <div className="rounded-2xl border bg-card p-5 text-center" data-testid="ai-plan-setup">
      <span className="mx-auto grid size-12 place-items-center rounded-full bg-primary/10">
        <Sparkles className="size-6 text-primary" aria-hidden />
      </span>
      <h3 className="mt-3 text-base font-semibold">
        {keyReady ? 'Your API key is ready' : 'Turn a goal into a plan'}
      </h3>
      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
        Describe what you want to finish and by when. AI breaks it into concrete sessions and
        places them on your calendar — you review everything before it is added.
      </p>
      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
        {keyReady
          ? 'AI assistance is switched off. Turn it on to plan with the key already saved on this device.'
          : aiEnabled
            ? 'Add your own OpenAI API key in Settings to use AI planning.'
            : 'AI is off. Enable it and add your own OpenAI API key in Settings to use AI planning.'}
      </p>
      <Button
        className="mt-4 h-11 w-full rounded-xl"
        onClick={keyReady ? onEnable : onSettings}
        data-testid={keyReady ? 'ai-plan-enable' : 'ai-plan-open-settings'}
      >
        {keyReady ? 'Enable AI assistance' : 'Open AI settings'}
      </Button>
    </div>
  );
}

function GoalInput({
  goal,
  setGoal,
  online,
  onGenerate,
}: {
  goal: string;
  setGoal: (value: string) => void;
  online: boolean;
  onGenerate: () => void;
}) {
  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-base font-semibold">What do you want to finish?</h3>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
          Include the amount of work and the deadline. The more specific the goal, the better the
          schedule.
        </p>
      </div>

      <Textarea
        value={goal}
        onChange={(e) => setGoal(e.target.value)}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') onGenerate();
        }}
        placeholder="Describe your goal, expected outcome, and available time"
        rows={6}
        autoFocus
        aria-label="Describe your goal"
        className="max-h-[240px] min-h-[150px] resize-none overflow-y-auto"
        data-testid="ai-plan-goal-input"
      />

      {!online && (
        <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
          Planning needs a connection. Your goal stays on this screen.
        </p>
      )}

      <p className="text-[11px] leading-relaxed text-muted-foreground">
        Your goal is sent to OpenAI using your own API key. Nothing is added to your plan until you
        review and confirm the tasks.
      </p>
    </div>
  );
}

function LoadingCard({ elapsed }: { elapsed: number }) {
  return (
    <div className="rounded-2xl border bg-card px-5 py-8 text-center" data-testid="ai-plan-loading">
      <Loader2 className="mx-auto size-6 animate-spin text-primary" aria-hidden />
      <p className="mt-3 text-sm font-semibold">Building your plan…</p>
      <p className="mt-1 text-xs tabular-nums text-muted-foreground" data-testid="ai-plan-elapsed">
        {elapsed}s
      </p>
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
        Splitting the work into sessions and checking the dates. This can take up to a minute for a
        detailed goal.
      </p>
    </div>
  );
}

function ErrorCard({
  message,
  canRetry,
  onRetry,
  onSettings,
  onClose,
}: {
  message: string;
  canRetry: boolean;
  onRetry: () => void;
  onSettings: () => void;
  onClose: () => void;
}) {
  return (
    <div className="rounded-2xl border bg-card px-5 py-8 text-center" data-testid="ai-plan-error">
      <AlertCircle className="mx-auto size-6 text-destructive" aria-hidden />
      <p className="mt-3 text-sm font-semibold" data-testid="ai-plan-error-message">
        {message}
      </p>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
        Nothing was added to your plan.
      </p>
      <div className="mt-4 flex flex-col gap-2">
        {canRetry && (
          <Button className="h-11 rounded-xl" onClick={onRetry} data-testid="ai-plan-error-retry">
            Try again
          </Button>
        )}
        <Button
          variant="outline"
          className="h-11 rounded-xl"
          onClick={onSettings}
          data-testid="ai-plan-error-settings"
        >
          Open AI settings
        </Button>
        <Button
          variant="ghost"
          className="h-11 rounded-xl"
          onClick={onClose}
          data-testid="ai-plan-error-close"
        >
          Close
        </Button>
      </div>
    </div>
  );
}

function PlanPreview({
  plan,
  checked,
  onToggle,
  onToggleAll,
  onStartOver,
}: {
  plan: GeneratedPlan;
  checked: boolean[];
  onToggle: (index: number) => void;
  onToggleAll: (on: boolean) => void;
  onStartOver: () => void;
}) {
  const groups = useMemo(() => {
    const map = new Map<string, Array<{ task: PlanTaskDraft; index: number }>>();
    plan.tasks.forEach((task, index) => {
      const list = map.get(task.scheduledDateKey) ?? [];
      list.push({ task, index });
      map.set(task.scheduledDateKey, list);
    });
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [plan]);

  const allChecked = checked.length > 0 && checked.every(Boolean);
  const checkedCount = checked.filter(Boolean).length;
  const totalMinutes = plan.tasks.reduce((a, t) => a + t.expectedDurationMinutes, 0);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border bg-card p-4" data-testid="ai-plan-summary">
        <h3 className="text-base font-bold leading-tight">{plan.planTitle}</h3>
        {plan.summary && (
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{plan.summary}</p>
        )}
        <p className="mt-2 text-xs tabular-nums text-muted-foreground">
          {plan.tasks.length} {plan.tasks.length === 1 ? 'session' : 'sessions'} ·{' '}
          {formatDuration(totalMinutes * 60)} total
        </p>
      </div>

      <div className="flex items-center justify-between px-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {checkedCount} of {plan.tasks.length} selected
        </p>
        <button
          onClick={() => onToggleAll(!allChecked)}
          className="text-xs font-semibold text-primary transition-colors hover:underline"
          data-testid="ai-plan-toggle-all"
        >
          {allChecked ? 'Clear all' : 'Select all'}
        </button>
      </div>

      <div className="space-y-4">
        {groups.map(([dayKey, items]) => (
          <section key={dayKey} aria-label={planDayLabel(dayKey)}>
            <div className="mb-1.5 flex items-center justify-between px-1">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {planDayLabel(dayKey)}
              </h4>
              <span className="text-[11px] tabular-nums text-muted-foreground">
                {items.length} {items.length === 1 ? 'task' : 'tasks'}
              </span>
            </div>
            <ul className="flex flex-col gap-1.5">
              {items.map(({ task, index }) => (
                <PlanTaskRow
                  key={`${dayKey}-${index}`}
                  task={task}
                  checked={checked[index] ?? true}
                  onToggle={() => onToggle(index)}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>

      <p className="px-1 text-[11px] leading-relaxed text-muted-foreground">
        Untick anything you don&apos;t want. Added tasks appear on their day in Weekly.
        You can edit or delete them like any other task.
      </p>

      <button
        onClick={onStartOver}
        className="mx-auto block text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        data-testid="ai-plan-edit-goal"
      >
        Change goal and try again
      </button>
    </div>
  );
}

function PlanTaskRow({
  task,
  checked,
  onToggle,
}: {
  task: PlanTaskDraft;
  checked: boolean;
  onToggle: () => void;
}) {
  const style = planTasksToInputs([task])[0];
  const { Icon } = iconMeta(style.icon);
  const color = taskColorMeta(style.color).hex;

  return (
    <li>
      <button
        type="button"
        onClick={onToggle}
        aria-pressed={checked}
        data-testid="ai-plan-task"
        className={cn(
          'flex w-full items-start gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors',
          checked ? 'border-primary/30 bg-card' : 'border-border bg-muted/30 opacity-60',
        )}
      >
        <span
          className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full text-white"
          style={{ backgroundColor: color }}
        >
          <Icon className="size-4" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className="truncate text-sm font-semibold">{task.title}</span>
            <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
              {task.scheduledStart ? `${task.scheduledStart} · ` : ''}
              {formatDuration(task.expectedDurationMinutes * 60)}
            </span>
          </span>
          <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">
            {task.detail}
          </span>
          {task.category && (
            <span className="mt-1 inline-block rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              {task.category}
            </span>
          )}
        </span>
        <span className="mt-0.5 shrink-0 text-primary" aria-hidden>
          {checked ? <SquareCheck className="size-5" /> : <Square className="size-5 text-muted-foreground" />}
        </span>
      </button>
    </li>
  );
}
