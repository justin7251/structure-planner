'use client';

import { useAppStore } from '@/store/use-app-store';
import { leafSteps, toggleStep } from '@/lib/planning';
import type { Task } from '@/types';

export function TaskProgress({ task, compact = false }: { task: Task; compact?: boolean }) {
  const updateTask = useAppStore((s) => s.updateTask);
  const steps = task.steps ?? [];
  const leaves = leafSteps(steps);
  const current = leaves.find((s) => !s.done);
  const next = leaves.find((s) => !s.done && s.id !== current?.id);
  if (!task.outcome && !steps.length) return null;
  return <section className="mt-3 space-y-3 rounded-xl border bg-card p-3" aria-label="Execution plan">
    {task.outcome && <div><p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Your goal</p><p className="mt-1 text-sm">{task.outcome}</p></div>}
    {current && <div><p className="text-[11px] font-semibold uppercase tracking-wide text-primary">Do this now{current.minutes ? ` · ${current.minutes} min` : ''}</p><label className="mt-1 flex min-h-11 items-center gap-2 text-sm font-medium"><input type="checkbox" checked={current.done} onChange={() => updateTask(task.id, { steps: toggleStep(steps, current.id) })} className="size-5 shrink-0 accent-primary" />{current.title}</label>{next && !compact && <p className="text-xs text-muted-foreground">Next: {next.title}</p>}</div>}
    {leaves.length > 0 && <details><summary className="cursor-pointer py-1 text-xs text-muted-foreground">{leaves.filter((s) => s.done).length} of {leaves.length} steps complete</summary><div className="mt-1 space-y-1">{leaves.map((step) => <label key={step.id} className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={step.done} onChange={() => updateTask(task.id, { steps: toggleStep(steps, step.id) })} className="size-5 shrink-0 accent-primary" /><span className={step.done ? 'text-muted-foreground line-through' : ''}>{step.title}</span></label>)}</div></details>}
    {!current && leaves.length > 0 && <p className="text-xs font-medium text-primary">All steps done. Press Done when you have finished your goal.</p>}
  </section>;
}
