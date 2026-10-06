'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, Plus, Sparkles, Trash2 } from 'lucide-react';
import { requestPlan } from '@/lib/ai/plan-client';
import { genId } from '@/lib/id';
import { leafSteps, stepMinutes } from '@/lib/planning';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { Task, TaskStep } from '@/types';

export interface PlanningDraft {
  planningMode: 'quick' | 'thoughtful';
  priority: Task['priority'];
  outcome: string;
  steps: TaskStep[];
}

export function TaskPlanningFields({ value, onChange, minutes, title }: {
  value: PlanningDraft; onChange: (value: PlanningDraft) => void; minutes: number; title: string;
}) {
  const [expanded, setExpanded] = useState(value.planningMode === 'thoughtful' || !!value.outcome || value.steps.length > 0);
  const [generating, setGenerating] = useState(false);
  const [suggestion, setSuggestion] = useState<{ outcome: string; steps: TaskStep[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const suggest = async () => {
    if (generating || !title.trim()) return;
    setGenerating(true); setError(null); setSuggestion(null);
    try {
      const plan = await requestPlan(`Break this single task into a short ordered checklist of concrete actions for one ${minutes || 30}-minute work block. Task: ${title}. Expected outcome: ${value.outcome || 'Help define a specific achievable outcome.'} Return the actions as tasks, each with a clear stopping point and realistic duration. All actions must fit within this block; do not add unrelated work or distribute it over future days. Use the summary to describe the expected outcome. Ask for no example tasks.`);
      if (alive.current) setSuggestion({ outcome: plan.summary, steps: plan.tasks.slice(0, 12).map((task) => ({ id: genId('step'), title: task.detail ? `${task.title}: ${task.detail}` : task.title, minutes: task.expectedDurationMinutes, done: false, parentId: null })) });
    } catch (err) { if (alive.current) setError(err instanceof Error ? err.message : 'Unable to suggest steps. You can add them yourself.'); }
    finally { if (alive.current) setGenerating(false); }
  };
  const update = (patch: Partial<PlanningDraft>) => onChange({ ...value, ...patch });
  const editStep = (id: string, patch: Partial<TaskStep>) => update({ steps: value.steps.map((s) => s.id === id ? { ...s, ...patch } : s) });
  const addStep = (parentId: string | null = null) => {
    const step: TaskStep = { id: genId('step'), title: '', minutes: null, done: false, parentId };
    const steps = [...value.steps];
    if (parentId) {
      const parent = steps.findIndex((s) => s.id === parentId);
      let index = parent + 1;
      while (steps[index]?.parentId === parentId) index++;
      steps.splice(index, 0, step);
    } else steps.push(step);
    update({ steps });
  };
  const remove = (id: string) => update({ steps: value.steps.filter((s) => s.id !== id && s.parentId !== id) });
  const move = (id: string, direction: number) => {
    const step = value.steps.find((s) => s.id === id)!;
    const siblings = value.steps.filter((s) => (s.parentId ?? null) === (step.parentId ?? null));
    const index = siblings.findIndex((s) => s.id === id);
    const target = siblings[index + direction];
    if (!target) return;
    const group = (item: TaskStep) => value.steps.filter((s) => s.id === item.id || s.parentId === item.id);
    const moving = group(step);
    const steps = value.steps.filter((s) => !moving.includes(s));
    const targetGroup = group(target);
    const position = direction < 0 ? steps.indexOf(target) : steps.indexOf(targetGroup[targetGroup.length - 1]) + 1;
    steps.splice(position, 0, ...moving);
    update({ steps });
  };
  const total = stepMinutes(value.steps);
  const hasTitle = title.trim().length > 0;
  const unestimated = leafSteps(value.steps).some((s) => s.minutes == null);
  const mismatched = value.steps.some((s) => s.minutes != null && value.steps.some((child) => child.parentId === s.id) && stepMinutes(value.steps, s.id) > s.minutes);

  return (
    <section className="border-t" aria-label="Task planning">
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={expanded ? 'task-planning-fields' : undefined}
        className="flex min-h-11 w-full items-center justify-between gap-2 text-left text-sm font-semibold"
        onClick={() => {
          setExpanded(!expanded);
          if (!expanded && value.planningMode === 'quick') update({ planningMode: 'thoughtful' });
        }}
        data-testid="task-planning-toggle"
      >
        Make smaller steps
        <ChevronDown className={expanded ? 'size-4 rotate-180 text-muted-foreground' : 'size-4 text-muted-foreground'} aria-hidden />
      </button>
      {expanded && <div id="task-planning-fields" className="space-y-4 pb-3 pt-1">
        <div>
          <button
            type="button"
            onClick={suggest}
            disabled={generating || !hasTitle}
            aria-describedby={hasTitle ? undefined : 'task-ai-help-hint'}
            className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-primary disabled:text-muted-foreground"
          >
            <Sparkles className="size-4" aria-hidden />
            {generating ? 'Thinking of steps…' : 'Ask AI for help'}
          </button>
          {!hasTitle && <p id="task-ai-help-hint" className="text-xs text-muted-foreground">Enter a task name to enable AI help.</p>}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="task-outcome">What do you want to finish?</Label>
          <Textarea id="task-outcome" value={value.outcome} onChange={(e) => update({ outcome: e.target.value })} rows={2} />
          <p className="text-xs text-muted-foreground">Aim for a result you can finish in {minutes || 30} minutes.</p>
        </div>
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Smaller steps</h3>
          {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
          {suggestion && <div className="space-y-2 rounded-lg border border-primary/30 p-3"><p className="text-xs font-semibold">Suggested plan</p><p className="text-sm">{suggestion.outcome}</p><ol className="list-inside list-decimal space-y-1 text-xs">{suggestion.steps.map((step) => <li key={step.id}>{step.title} · {step.minutes} min</li>)}</ol><p className="text-xs text-muted-foreground">Review before applying. Your existing steps stay in place.</p><div className="flex gap-3"><button type="button" onClick={() => { update({ outcome: value.outcome || suggestion.outcome, steps: [...value.steps, ...suggestion.steps] }); setSuggestion(null); }} className="min-h-11 text-sm font-semibold text-primary">Add suggested steps</button><button type="button" onClick={() => setSuggestion(null)} className="min-h-11 text-sm text-muted-foreground">Dismiss</button></div></div>}
          {value.steps.map((step, index) => (
            <div key={step.id} className={step.parentId ? 'ml-4 border-l pl-3' : undefined}>
              <div className="flex gap-2">
                <Input aria-label={`Step ${index + 1}`} value={step.title} onChange={(e) => editStep(step.id, { title: e.target.value })} className="min-w-0 flex-1" />
                <Input type="number" min={1} max={1440} aria-label={`Step ${index + 1} minutes`} placeholder="min" value={step.minutes ?? ''} onChange={(e) => editStep(step.id, { minutes: e.target.value === '' ? null : Number(e.target.value) })} className="w-20" />
              </div>
              <details><summary className="cursor-pointer py-2 text-xs text-muted-foreground">Step options</summary><div className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                {!step.parentId && <button type="button" onClick={() => addStep(step.id)} className="min-h-11 px-2">Make it smaller</button>}
                <button type="button" aria-label={`Move step ${index + 1} up`} onClick={() => move(step.id, -1)} className="grid size-11 place-items-center"><ArrowUp className="size-3.5" /></button>
                <button type="button" aria-label={`Move step ${index + 1} down`} onClick={() => move(step.id, 1)} className="grid size-11 place-items-center"><ArrowDown className="size-3.5" /></button>
                <button type="button" aria-label={`Remove step ${index + 1}`} onClick={() => remove(step.id)} className="grid size-11 place-items-center"><Trash2 className="size-3.5" /></button>
              </div></details>
            </div>
          ))}
          <button type="button" onClick={() => addStep()} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-primary"><Plus className="size-4" />Add step</button>
          {value.steps.length > 0 && <p className={total > minutes || mismatched ? 'text-xs text-amber-700 dark:text-amber-400' : 'text-xs text-muted-foreground'} role="status">
            {total} minutes{unestimated ? ' estimated so far' : ' across steps'}.
            {total > minutes && ' These steps need more time. Add more minutes or make the steps shorter.'}
            {mismatched && ' The smaller steps need more time than the bigger step.'}
          </p>}
        </div>
        {!value.outcome && value.steps.length === 0 && <button type="button" onClick={() => {
          update({ planningMode: 'quick' });
          setExpanded(false);
        }} className="min-h-11 text-sm text-muted-foreground">I don’t need steps</button>}
      </div>}
    </section>
  );
}
