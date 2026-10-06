'use client';

import { Check, ChevronRight, Play, X } from 'lucide-react';
import { formatDuration } from '@/lib/format';
import { colorWithAlpha, iconMeta, taskColorMeta } from '@/lib/task-style';
import type { NextSuggestion } from '@/lib/suggest';

/**
 * Today's adaptive prompt: one suggested next task, one Start button. The
 * suggestion is advisory — every task is still reachable from the plan and
 * the card can be ignored.
 */
export function NextUpCard({
  suggestion,
  showNiceWork,
  onStart,
  onOpen,
  onDismiss,
}: {
  suggestion: NextSuggestion | null;
  showNiceWork: boolean;
  onStart: () => void;
  onOpen: () => void;
  onDismiss: () => void;
}) {
  if (!suggestion) {
    if (!showNiceWork) return null;
    return (
      <section
        className="mt-3 flex items-start gap-2.5 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-3"
        aria-label="Nice work"
        data-testid="next-up-done"
      >
        <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-emerald-600 text-white">
          <Check className="size-4" strokeWidth={3} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold">Nice work.</p>
          <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
            Nothing else is waiting. Capture what&apos;s next in your Inbox.
          </p>
        </div>
        <button
          onClick={onDismiss}
          aria-label="Dismiss"
          className="rounded-md p-0.5 text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground"
        >
          <X className="size-3.5" aria-hidden />
        </button>
      </section>
    );
  }

  const { task, reason, availableMinutes } = suggestion;
  const meta = taskColorMeta(task.color);
  const { Icon } = iconMeta(task.icon);

  return (
    <section
      className="mt-3 overflow-hidden rounded-2xl border bg-card"
      aria-label="Suggested next task"
      data-testid="next-up"
    >
      <div className="flex items-baseline justify-between px-3.5 pt-3">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {showNiceWork ? 'Nice work. What’s next?' : 'What’s next?'}
        </p>
        <span className="text-[11px] text-muted-foreground">Suggested</span>
      </div>

      <button
        onClick={onOpen}
        className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-muted/30"
        data-testid="next-up-open"
      >
        <span
          className="grid size-9 shrink-0 place-items-center rounded-full text-white"
          style={{ backgroundColor: meta.hex }}
          aria-hidden
        >
          <Icon className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold leading-tight">
            {task.title}
          </span>
          <span className="mt-0.5 block truncate text-[11px] tabular-nums text-muted-foreground">
            {task.category && `${task.category} · `}{reason} · {formatDuration(task.expectedDurationMinutes * 60)} estimate
            {availableMinutes > 0 && <> · ~{formatDuration(availableMinutes * 60)} available</>}
          </span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground/60" aria-hidden />
      </button>

      <div className="px-3.5 pb-3">
        <button
          onClick={onStart}
          data-testid="next-up-start"
          className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl text-sm font-bold text-white transition-transform active:scale-[0.98]"
          style={{
            backgroundColor: meta.hex,
            boxShadow: `0 6px 18px ${colorWithAlpha(meta.hex, '40')}`,
          }}
        >
          <Play className="size-4 fill-current" aria-hidden />
          Start
        </button>
      </div>
    </section>
  );
}
