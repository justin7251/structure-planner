/**
 * Plan client — the goal-to-schedule pipeline around the provider call:
 * enablement, online check, daily cap, request construction, usage
 * accounting, and the mapping from validated drafts into the app's
 * TaskInput shape (icon/color included so a generated plan looks coherent).
 *
 * Mirrors review-client deliberately: the UI never talks to the provider
 * directly, and the key still lives only in its own device-local entry.
 */

import { format } from 'date-fns';
import { dateKeyOf } from '@/lib/format';
import { useAppStore, type TaskInput } from '@/store/use-app-store';
import {
  MAX_PLAN_TASKS,
  ReviewError,
  callPlanModel,
  type GeneratedPlan,
  type PlanPayload,
  type PlanTaskDraft,
} from '@/lib/ai/provider';
import {
  DAILY_REVIEW_CAP,
  getApiKey,
  getUsageToday,
  recordAiUsage,
} from '@/lib/ai/review-client';
import type { TaskColor } from '@/types';

/** Turn a free-text goal into a validated, displayable plan. */
export async function requestPlan(goal: string): Promise<GeneratedPlan> {
  const state = useAppStore.getState();

  if (!state.aiEnabled) throw new ReviewError('config', 'AI is not enabled.');
  const apiKey = getApiKey();
  if (!apiKey) throw new ReviewError('config', 'No API key configured.');
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new ReviewError('network', 'Planning needs a connection — try again when you are online.');
  }
  if (getUsageToday() >= DAILY_REVIEW_CAP) {
    throw new ReviewError('provider', "That is today's AI limit. Back tomorrow.");
  }

  const now = new Date();
  const payload: PlanPayload = {
    goal: goal.trim(),
    todayDateKey: dateKeyOf(now),
    todayWeekday: format(now, 'EEEE'),
    maxTasks: MAX_PLAN_TASKS,
    locale: 'en',
  };

  const plan = await callPlanModel(payload, apiKey);
  recordAiUsage();
  return plan;
}

// ── draft → store input ───────────────────────────────────────────────

interface StyleHint {
  icon: string;
  color: TaskColor;
}

/**
 * A small, deterministic visual vocabulary for generated work. The model is
 * not asked to choose icons/colors — that would lengthen the response and
 * add another field to validate — so the plan reads as one coherent thing
 * while related sessions share a glyph.
 */
function styleForTask(task: PlanTaskDraft): StyleHint {
  const text = `${task.category ?? ''} ${task.title} ${task.detail}`.toLowerCase();
  if (/(read|book|page|chapter|novel|literature)/.test(text)) {
    return { icon: 'book', color: 'blue' };
  }
  if (/(study|learn|course|exam|revise|revision|lesson|practice|homework)/.test(text)) {
    return { icon: 'graduation', color: 'purple' };
  }
  if (/(run|gym|workout|exercise|walk|train|fitness|yoga|stretch)/.test(text)) {
    return { icon: 'dumbbell', color: 'green' };
  }
  if (/(write|writing|essay|draft|blog|journal|chapter draft)/.test(text)) {
    return { icon: 'pen', color: 'orange' };
  }
  if (/(code|develop|build|program|app|project)/.test(text)) {
    return { icon: 'code', color: 'teal' };
  }
  if (/(clean|tidy|home|chore|declutter)/.test(text)) {
    return { icon: 'home', color: 'yellow' };
  }
  if (/(email|inbox|admin|paperwork|form)/.test(text)) {
    return { icon: 'mail', color: 'slate' };
  }
  if (/(music|guitar|piano|draw|design|art|paint)/.test(text)) {
    return { icon: 'music', color: 'pink' };
  }
  return { icon: 'sparkles', color: 'coral' };
}

/** Map validated plan tasks onto the exact shape `addTasks` accepts. */
export function planTasksToInputs(tasks: PlanTaskDraft[]): TaskInput[] {
  return tasks.map((task) => {
    const style = styleForTask(task);
    return {
      title: task.title,
      category: task.category,
      detail: task.detail,
      planningMode: 'thoughtful',
      outcome: task.detail,
      expectedDurationMinutes: task.expectedDurationMinutes,
      scheduledStart: task.scheduledStart,
      scheduledDateKey: task.scheduledDateKey,
      color: style.color,
      icon: style.icon,
    };
  });
}
