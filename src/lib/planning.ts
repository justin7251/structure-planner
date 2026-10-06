import type { TaskStep } from '@/types';

/** Children replace a parent's estimate; each minute is counted once. */
export function stepMinutes(steps: TaskStep[], parentId: string | null = null): number {
  return steps.filter((s) => (s.parentId ?? null) === parentId).reduce((sum, step) => {
    const children = steps.filter((s) => s.parentId === step.id);
    return sum + (children.length ? stepMinutes(steps, step.id) : step.minutes ?? 0);
  }, 0);
}

export function leafSteps(steps: TaskStep[]): TaskStep[] {
  return steps.filter((s) => !steps.some((child) => child.parentId === s.id));
}

export function toggleStep(steps: TaskStep[], id: string): TaskStep[] {
  const selected = steps.find((s) => s.id === id);
  if (!selected) return steps;
  const descendants = new Set([id]);
  for (let i = 0; i < steps.length; i++) {
    for (const step of steps) if (step.parentId && descendants.has(step.parentId)) descendants.add(step.id);
  }
  const next = steps.map((s) => descendants.has(s.id) ? { ...s, done: !selected.done } : { ...s });
  for (let i = 0; i < next.length; i++) {
    for (const step of next) {
      const children = next.filter((s) => s.parentId === step.id);
      if (children.length) step.done = children.every((s) => s.done);
    }
  }
  return next;
}

/** Validate optional planning fields when reading older or remote records. */
export function normalizeSteps(value: unknown): TaskStep[] {
  if (!Array.isArray(value)) return [];
  const ids = new Set<string>();
  const steps: TaskStep[] = [];
  for (const entry of value.slice(0, 100)) {
    if (!entry || typeof entry.id !== 'string' || ids.has(entry.id) || typeof entry.title !== 'string') continue;
    ids.add(entry.id);
    steps.push({ id: entry.id, title: entry.title, done: entry.done === true,
      minutes: typeof entry.minutes === 'number' && Number.isFinite(entry.minutes) && entry.minutes > 0 ? Math.min(1440, Math.round(entry.minutes)) : null,
      parentId: typeof entry.parentId === 'string' && entry.parentId !== entry.id ? entry.parentId : null });
  }
  // Only earlier parents are valid. This also prevents cycles in remote data.
  const seen = new Set<string>();
  return steps.map((step) => {
    const parentId = step.parentId && seen.has(step.parentId) ? step.parentId : null;
    seen.add(step.id);
    return { ...step, parentId };
  });
}

export function normalizeAvailability(value: unknown): Record<string, number> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([key, minutes]) =>
    /^\d{4}-\d{2}-\d{2}$/.test(key) && typeof minutes === 'number' && Number.isFinite(minutes) && minutes >= 0 && minutes <= 1440));
}
