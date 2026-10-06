import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { genId } from '@/lib/id';
import { dateKeyOf, todayKey } from '@/lib/format';
import { suggestRating } from '@/lib/rating/suggestRating';
import {
  closeSegments,
  elapsedSeconds,
  isPausedLog,
  pauseSegments,
  resumeSegments,
  segmentsSeconds,
  timerSegments,
} from '@/lib/timer/engine';
import { writeActiveTimer, writeLogUpdate, writeNewLog } from '@/lib/timer/firestoreWriters';
import { buildSeed } from '@/lib/seed';
import { defaultColorForIndex, defaultIconForIndex } from '@/lib/task-style';
import { haptics } from '@/lib/haptics';
import { notifications } from '@/lib/notifications';
import {
  CHALLENGE_LENGTH_DAYS,
  DEFAULT_CHALLENGE_TITLE,
  challengeDayIndex,
  challengeDayKey,
  challengeTaskFrom,
  challengeTaskId,
  challengeTasksFrom,
  isChallengeLocked,
} from '@/lib/challenge';
import {
  habitHorizonEnd,
  habitOccurrences,
  habitTaskFrom,
  normalizeDaysOfWeek,
} from '@/lib/habits';
import { isFirebaseConfigured } from '@/lib/firebase/config';
import { useAuthStore } from '@/store/use-auth-store';
import type { AuthUser } from '@/lib/firebase/auth';
import type {
  ActiveTimer,
  Challenge,
  ChallengeInput,
  Habit,
  HabitInput,
  Log,
  ManualLogInput,
  Note,
  NoteInput,
  Profile,
  Rating,
  RatingThresholds,
  TabId,
  Task,
  TaskColor,
} from '@/types';
import type { AiReview, ReviewAnswerBlock, ReviewFixEdit } from '@/lib/ai/provider';
import { applyFixToText, formatAnswerBlocks } from '@/lib/ai/provider';

/**
 * Client state (Zustand) — the local-first source of truth.
 *
 * `tasks` / `logs` mirror the Firestore subcollections; `activeTimer` is
 * the §4.2 Zustand mirror of the running log so the UI reacts instantly
 * without waiting on a snapshot round-trip. Everything except UI flags is
 * persisted to on-device storage, so a running timer survives refreshes
 * and app kills (§4.4 recovery additionally reconciles on load).
 */

function defaultProfile(): Profile {
  return {
    uid: 'local-user',
    displayName: 'You',
    email: null,
    createdAt: new Date().toISOString(),
    settings: {
      defaultRatingThresholds: { badThreshold: 1.5 },
      notificationsEnabled: false,
      dailyGoalMinutes: null,
    },
  };
}

export interface TaskInput {
  title: string;
  planningMode?: Task['planningMode'];
  priority?: Task['priority'];
  outcome?: Task['outcome'];
  steps?: Task['steps'];
  actualOutcome?: Task['actualOutcome'];
  outcomeStatus?: Task['outcomeStatus'];
  category: string | null;
  /** Optional concrete scope, e.g. "Pages 110–120" / "Push-ups × 20". */
  detail?: string | null;
  /** "yyyy-MM-dd" — the day this plan belongs to; null = undated (today-timeline). */
  scheduledDateKey?: string | null;
  /** Captured for later — no day/start yet. Inbox tasks stay out of Today. */
  inboxed?: boolean;
  /** Set when this task is an occurrence of a recurring habit. */
  habitId?: string | null;
  expectedDurationMinutes: number;
  scheduledStart: string | null;
  color?: TaskColor;
  icon?: string;
}

/** NoteInput lives in @/types; TaskInput (below) is the store's task form shape. */

/** Which cloud collection a tombstone refers to. */
export type DeleteKind = 'tasks' | 'logs' | 'notes' | 'challenges' | 'habits';

/** Durable deletion record. Deleting is invisible to queries — Firestore can
 *  never tell another device "this doc is gone" — so deletions travel as
 *  tombstones: kept locally until the cloud confirms, mirrored into the
 *  `deletions` subcollection so every device drops the same doc. Without
 *  this, any stale session re-pushes the doc and deleted tasks resurrect. */
export interface PendingDelete {
  kind: DeleteKind;
  id: string;
  /** Deletion clock — doubles as the LWW tiebreaker vs. a newer local edit. */
  deletedAt: string;
}

/** Tombstone map key: `${kind}:${id}`. */
export function pendingDeleteKey(kind: DeleteKind, id: string): string {
  return `${kind}:${id}`;
}

interface AppState {
  // ── persisted ────────────────────────────────────────────────
  profile: Profile;
  /** Uid whose data the local store currently mirrors (account-switch guard).
   *  null = no signed-in account has claimed this device's data yet. */
  dataOwnerUid: string | null;
  tasks: Record<string, Task>;
  logs: Record<string, Log>;
  /** Quick notes from the Note Taker (standalone or linked to any task). */
  notes: Record<string, Note>;
  /** 30-day challenges — at most one active at a time. */
  challenges: Record<string, Challenge>;
  /** Recurring task templates; occurrences are ordinary tasks with `habitId`. */
  habits: Record<string, Habit>;
  /** AI reviews, keyed by note id. Device-local by design — EXCLUDED from
   *  the Firestore mirror (zero sync-engine surface, plan §6.2). */
  aiReviews: Record<string, AiReview>;
  /** AI note review opt-in (plan P5). The API key itself is NOT stored here —
   *  it lives in its own localStorage entry no serialization touches. */
  aiEnabled: boolean;
  /** Tombstones awaiting cloud confirmation — persisted, survives restarts. */
  pendingDeletes: Record<string, PendingDelete>;
  activeTimer: ActiveTimer | null;
  seededAt: string | null;
  /** False until the visitor opened the app (landing page gate). */
  hasEnteredApp: boolean;

  // ── ephemeral UI ─────────────────────────────────────────────
  activeTab: TabId;
  plannerDateKey: string;
  setPlannerDate: (dateKey: string) => void;
  completionTaskId: string | null;
  requestFinish: (taskId: string) => void;
  closeCompletion: () => void;
  completionNote: { taskId: string; dateKey: string; at: number } | null;
  dismissCompletionNote: () => void;
  /** Log awaiting its reflective rating moment. */
  ratingSheetLogId: string | null;
  /** Task completed this session — powers the "Nice work" moment on Today. */
  lastCompleted: { taskId: string; taskTitle: string; at: number } | null;
  dismissLastCompleted: () => void;
  taskFormOpen: boolean;
  editingTaskId: string | null;
  manualTimeOpen: boolean;
  /** Task pre-selected for the manual-time sheet. */
  manualTimeTaskId: string | null;
  manualTimeDateKey: string | null;
  /** Task context sheet (Structured-style long-press/tap actions). */
  taskActionsOpen: boolean;
  actionsTaskId: string | null;
  actionsDateKey: string | null;
  /** "HH:mm" prefill for a fresh task form (tap an empty timeline slot). */
  taskFormPrefill: string | null;
  taskFormBreakdown: boolean;
  /** "yyyy-MM-dd" day prefill for a fresh task form (plan from Overview). */
  taskFormDatePrefill: string | null;
  /** Note Taker capture sheet. */
  noteTakerOpen: boolean;
  /** Task pre-linked for the note being written (opened from a task's action sheet). */
  noteTakerTaskId: string | null;
  noteTakerDateKey: string | null;
  /** AI plan builder sheet (goal → scheduled tasks). */
  aiPlanOpen: boolean;
  /** Selected day ("YYYY-MM-DD") in the Overview tab. */
  overviewDateKey: string;
  isFirstRun: boolean;

  // ── recovery (§4.4) ──────────────────────────────────────────
  reconcile: () => void;
  ensureSeeded: () => void;

  // ── task CRUD ────────────────────────────────────────────────
  addTask: (input: TaskInput) => Task;
  /** Batch create — one store write for a whole generated plan. */
  addTasks: (inputs: TaskInput[]) => Task[];
  /** One-field capture: title only, straight into the Inbox. */
  captureInboxTask: (title: string) => Task | null;
  /** Move an Inbox task onto a day (defaults to today) without losing its title. */
  scheduleInboxTask: (taskId: string, dateKey?: string) => void;
  updateTask: (taskId: string, patch: Partial<TaskInput>) => void;
  archiveTask: (taskId: string) => void;
  restoreTask: (taskId: string) => void;
  deleteTask: (taskId: string) => void;
  /** Sync bookkeeping: drop tombstones the cloud has confirmed. */
  clearPendingDeletes: (keys: string[]) => void;

  // ── timer flows (§4.2 / §4.3) ────────────────────────────────
  startTimer: (taskId: string) => boolean;
  stopTimer: () => boolean;
  /** Freeze elapsed time without ending the attempt. */
  pauseTimer: () => void;
  /** Continue a paused attempt as a new timestamp segment. */
  resumeTimer: () => void;
  abandonRunning: () => void;
  continueLater: () => void;
  markNotDone: (taskId: string) => void;
  /** Quick-complete: done today without timing — actual stays null, so no fake ratio. */
  markCompleteToday: (taskId: string) => boolean;

  // ── manual backfill (§3.1) ───────────────────────────────────
  addManualLog: (input: ManualLogInput) => { log: Log; merged: boolean };

  // ── note taker ───────────────────────────────────────────────
  addNote: (input: NoteInput) => Note;
  deleteNote: (noteId: string) => void;

  // ── 30-day challenges ────────────────────────────────────────
  /** Start a challenge; archives any currently-active one. */
  createChallenge: (input: ChallengeInput) => Challenge;
  /** Edit the title/goal (and the three things until the first check-in). */
  updateChallenge: (
    challengeId: string,
    patch: { title?: string; goal?: string; things?: [string, string, string] },
  ) => void;
  /** Toggle one of the three things for a day (defaults to today; past days back-fill). */
  toggleChallengeThing: (challengeId: string, thingIndex: number, dateKey?: string) => void;
  archiveChallenge: (challengeId: string) => void;
  deleteChallenge: (challengeId: string) => void;
  /** Create missing daily tasks for pre-existing or partially-generated challenges. */
  materializeChallengeTasks: () => number;

  // ── recurring habits ─────────────────────────────────────────
  /** Create a recurring template and materialize its upcoming occurrences.
   *  `linkTaskId` adopts an existing task as the first occurrence. */
  createHabit: (input: HabitInput, opts?: { linkTaskId?: string }) => Habit;
  /** Update the template and mirror the change onto future occurrences. */
  updateHabit: (habitId: string, patch: Partial<HabitInput>) => void;
  /** Stop repeating: delete the template, keep every occurrence as a one-off task. */
  stopHabit: (habitId: string) => void;
  /** Top up occurrence tasks through the rolling horizon. */
  materializeHabits: () => number;

  // ── AI review (plan §6.2 — device-local slice) ────────
  setAiEnabled: (enabled: boolean) => void;
  /** Persist a validated review (or a draft/answer update to one). */
  saveAiReview: (review: AiReview) => void;
  /** Draft autosave — quiet and reversible (plan P4). */
  updateAiReviewDraft: (noteId: string, cardIndex: number, text: string) => void;
  /** Final-card Save: append answers to the note in one atomic write,
   *  each marked "added from review", then clear the drafts. */
  saveReviewAnswers: (
    noteId: string,
    blocks: ReviewAnswerBlock[],
  ) => void;
  /** User-approved fixes land here: each replaces the FIRST occurrence of
   *  its find string in the stored note (skipped when the spot is gone),
   *  and the card is stamped in the review's appliedFixes. One atomic
   *  write for the whole batch. Draft-mode applies never come through the
   *  store — a draft has nothing to persist against (plan §4.1). */
  applyReviewFixesToNote: (noteId: string, edits: ReviewFixEdit[]) => void;

  // ── rating (§5) ──────────────────────────────────────────────
  confirmRating: (logId: string, rating: Rating) => void;
  openRatingSheet: (logId: string) => void;
  closeRatingSheet: () => void;

  // ── settings ─────────────────────────────────────────────────
  updateProfile: (patch: Partial<Pick<Profile, 'displayName'>>) => void;
  updateThresholds: (patch: Partial<RatingThresholds>) => void;
  setDailyGoalMinutes: (minutes: number | null) => void;
  setDailyAvailability: (dateKey: string, minutes: number | null) => void;
  setNotificationsEnabled: (enabled: boolean) => Promise<boolean>;
  setNotificationPreference: (kind: 'soon' | 'start' | 'finish' | 'checkin' | 'overtime', enabled: boolean) => void;
  /** Adopt the signed-in Google identity into the local profile (uid/email/name-if-default). */
  adoptAuthUser: (user: AuthUser) => void;
  /** Account-switch guard — MUST run before the Firestore mirror starts for a
   *  user. Wipes local data when it belongs to a different account. */
  claimDataOwner: (user: AuthUser) => void;
  // ── landing gate ───────────────────────────────────────────
  enterApp: () => void;
  exitToLanding: () => void;
  setActiveTab: (tab: TabId) => void;
  openTaskForm: (taskId?: string, prefillStart?: string | null, prefillDateKey?: string | null, breakdown?: boolean) => void;
  closeTaskForm: () => void;
  openManualTime: (taskId?: string, dateKey?: string | null) => void;
  closeManualTime: () => void;
  openNoteTaker: (prefillTaskId?: string | null, dateKey?: string | null) => void;
  closeNoteTaker: () => void;
  openAiPlan: () => void;
  closeAiPlan: () => void;
  openTaskActions: (taskId: string, dateKey?: string) => void;
  closeTaskActions: () => void;
  setOverviewDate: (key: string) => void;
  dismissFirstRun: () => void;

  // ── data management ──────────────────────────────────────────
  loadDemoData: () => void;
  resetAll: () => void;
}

function buildLog(opts: {
  profile: Profile;
  task: Task;
  status: Log['status'];
  entryMode: Log['entryMode'];
  startedAt: Date | null;
  completedAt: Date | null;
  actualDurationSeconds: number | null;
  dayKey: string;
}): Log {
  const suggested = suggestRating({
    status: opts.status,
    expectedMinutes: opts.task.expectedDurationMinutes,
    actualSeconds: opts.actualDurationSeconds,
    thresholds: opts.profile.settings.defaultRatingThresholds,
  });
  const startedIso = opts.startedAt ? opts.startedAt.toISOString() : null;
  const completedIso = opts.completedAt ? opts.completedAt.toISOString() : null;
  const segments: Log['segments'] =
    opts.status === 'running' && startedIso
      ? [{ startedAt: startedIso, endedAt: null }]
      : opts.actualDurationSeconds != null && startedIso && completedIso
        ? [{ startedAt: startedIso, endedAt: completedIso }]
        : undefined;
  return {
    id: genId('log'),
    taskId: opts.task.id,
    taskTitle: opts.task.title,
    expectedOutcome: opts.task.outcome ?? null,
    actualOutcome: opts.task.actualOutcome ?? null,
    outcomeStatus: opts.task.outcomeStatus ?? null,
    expectedMinutes: opts.task.expectedDurationMinutes,
    startedAt: startedIso,
    completedAt: completedIso,
    actualDurationSeconds: opts.actualDurationSeconds,
    segments,
    rating: null,
    ratingSource: null,
    suggestedRating: suggested,
    status: opts.status,
    entryMode: opts.entryMode,
    syncedAt: new Date().toISOString(), // local engine: write confirmed immediately
    dateKey: opts.dayKey,
  };
}

/**
 * Task completion → challenge tick. Generated challenge tasks carry the
 * challenge id and thing index, so finishing one on the timeline (timer,
 * quick-complete, or manual log) checks the matching daily thing.
 * Future days are never ticked early; back-filled past days are allowed.
 */
function challengeTickPatch(
  state: AppState,
  task: Task | undefined,
  dateKey: string,
): { challenges: Record<string, Challenge> } | null {
  if (!task?.challengeId || task.challengeThingIndex == null) return null;
  const challenge = state.challenges[task.challengeId];
  if (!challenge || challenge.archived) return null;
  if (challengeDayIndex(challenge, dateKey) == null || dateKey > todayKey()) return null;
  const prev = challenge.days[dateKey] ?? challenge.things.map(() => false);
  if (prev[task.challengeThingIndex]) return null;
  const next = [...prev];
  next[task.challengeThingIndex] = true;
  return {
    challenges: {
      ...state.challenges,
      [challenge.id]: {
        ...challenge,
        days: { ...challenge.days, [dateKey]: next },
        updatedAt: new Date().toISOString(),
      },
    },
  };
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      profile: defaultProfile(),
      dataOwnerUid: null,
      tasks: {},
      logs: {},
      notes: {},
      challenges: {},
      habits: {},
      aiReviews: {},
      aiEnabled: false,
      pendingDeletes: {},
      activeTimer: null,
      seededAt: null,
      hasEnteredApp: false,

      activeTab: 'week',
      plannerDateKey: todayKey(),
      setPlannerDate: (dateKey) => set({ plannerDateKey: dateKey }),
      completionTaskId: null,
      closeCompletion: () => set({ completionTaskId: null }),
      completionNote: null,
      dismissCompletionNote: () => set({ completionNote: null }),
      requestFinish: (taskId) => {
        const state = get();
        const task = state.tasks[taskId];
        if (!task) return;
        if (task.planningMode === 'thoughtful' || task.outcome || task.steps?.length) {
          set({ completionTaskId: taskId, taskActionsOpen: false });
          return;
        }
        const timer = state.activeTimer?.taskId === taskId ? state.activeTimer : null;
        const dateKey = (timer ? state.logs[timer.logId]?.dateKey : null) ?? todayKey();
        const completed = timer ? state.stopTimer() : state.markCompleteToday(taskId);
        if (completed) {
          set({ completionNote: { taskId, dateKey, at: Date.now() } });
        }
      },
      ratingSheetLogId: null,
      lastCompleted: null,
      taskFormOpen: false,
      editingTaskId: null,
      manualTimeOpen: false,
      manualTimeTaskId: null,
      manualTimeDateKey: null,
      taskActionsOpen: false,
      actionsTaskId: null,
      actionsDateKey: null,
      taskFormPrefill: null,
      taskFormBreakdown: false,
      taskFormDatePrefill: null,
      noteTakerOpen: false,
      noteTakerTaskId: null,
      noteTakerDateKey: null,
      aiPlanOpen: false,
      overviewDateKey: todayKey(),
      isFirstRun: false,

      // ── §4.4 recovery ─────────────────────────────────────────
      reconcile: () => {
        const state = get();
        const runningLog = Object.values(state.logs).find((l) => l.status === 'running');

        if (state.activeTimer) {
          const log = state.logs[state.activeTimer.logId];
          if (!log || log.status !== 'running') {
            // Timer mirror points at a finished/missing log — clear it.
            writeActiveTimer(null);
          }
          return;
        }
        if (runningLog) {
          // App was killed while a timer ran — restore from the log doc
          // (served from the persisted cache when offline).
          writeActiveTimer({
            logId: runningLog.id,
            taskId: runningLog.taskId,
            startedAt: runningLog.startedAt ? Date.parse(runningLog.startedAt) : Date.now(),
          });
        }
      },

      ensureSeeded: () => {
        const state = get();
        if (state.seededAt || Object.keys(state.tasks).length > 0) return;
        // Signed-in users (or a session being restored) start from their
        // cloud data — never pollute a fresh account with demo content.
        const authStatus = isFirebaseConfigured ? useAuthStore.getState().status : 'signedOut';
        if (authStatus !== 'signedOut') return;
        set({ seededAt: new Date().toISOString(), isFirstRun: false });
        get().reconcile();
      },

      // ── task CRUD ─────────────────────────────────────────────
      addTask: (input) => {
        const state = get();
        const index = Object.keys(state.tasks).length;
        const task: Task = {
          id: genId('task'),
          title: input.title.trim(),
          planningMode: input.planningMode ?? 'quick',
          priority: input.priority ?? null,
          outcome: input.outcome?.trim() || null,
          steps: input.steps ?? [],
          actualOutcome: input.actualOutcome ?? null,
          outcomeStatus: input.outcomeStatus ?? null,
          category: input.category?.trim() || null,
          detail: input.detail?.trim() || null,
          expectedDurationMinutes: input.expectedDurationMinutes,
          scheduledStart: input.scheduledStart,
          scheduledDateKey: input.scheduledDateKey ?? null,
          inboxed: input.inboxed ?? false,
          habitId: input.habitId ?? null,
          color: input.color ?? defaultColorForIndex(index),
          icon: input.icon ?? defaultIconForIndex(index),
          createdAt: new Date().toISOString(),
          archived: false,
          updatedAt: new Date().toISOString(),
        };
        set((s) => ({ tasks: { ...s.tasks, [task.id]: task } }));
        haptics.light();
        return task;
      },

      addTasks: (inputs) => {
        if (inputs.length === 0) return [];
        const state = get();
        const baseIndex = Object.keys(state.tasks).length;
        const nowIso = new Date().toISOString();
        const created: Task[] = inputs.map((input, i) => ({
          id: genId('task'),
          title: input.title.trim(),
          planningMode: input.planningMode ?? 'quick',
          priority: input.priority ?? null,
          outcome: input.outcome?.trim() || null,
          steps: input.steps ?? [],
          actualOutcome: input.actualOutcome ?? null,
          outcomeStatus: input.outcomeStatus ?? null,
          category: input.category?.trim() || null,
          detail: input.detail?.trim() || null,
          expectedDurationMinutes: input.expectedDurationMinutes,
          scheduledStart: input.scheduledStart,
          scheduledDateKey: input.scheduledDateKey ?? null,
          inboxed: input.inboxed ?? false,
          habitId: input.habitId ?? null,
          color: input.color ?? defaultColorForIndex(baseIndex + i),
          icon: input.icon ?? defaultIconForIndex(baseIndex + i),
          createdAt: nowIso,
          archived: false,
          updatedAt: nowIso,
        }));
        set((s) => ({
          tasks: { ...s.tasks, ...Object.fromEntries(created.map((t) => [t.id, t])) },
        }));
        haptics.success();
        return created;
      },

      captureInboxTask: (title) => {
        const trimmed = title.trim();
        if (!trimmed) return null;
        // Capture-first: only the title is required. A 30-minute estimate is
        // a sensible default the user can change later when they schedule it.
        return get().addTask({
          title: trimmed,
          category: null,
          detail: null,
          expectedDurationMinutes: 30,
          scheduledStart: null,
          scheduledDateKey: null,
          inboxed: true,
        });
      },

      scheduleInboxTask: (taskId, dateKey) => {
        const nowIso = new Date().toISOString();
        set((s) => {
          const task = s.tasks[taskId];
          if (!task) return s;
          return {
            tasks: {
              ...s.tasks,
              [taskId]: {
                ...task,
                inboxed: false,
                scheduledDateKey: dateKey ?? todayKey(),
                updatedAt: nowIso,
              },
            },
          };
        });
        haptics.light();
      },

      updateTask: (taskId, patch) => {
        set((s) => {
          const task = s.tasks[taskId];
          if (!task) return s;
          return {
            tasks: {
              ...s.tasks,
              [taskId]: {
                ...task,
                ...patch,
                title: patch.title !== undefined ? patch.title.trim() : task.title,
                category: patch.category !== undefined ? patch.category?.trim() || null : task.category,
                detail: patch.detail !== undefined ? patch.detail?.trim() || null : task.detail,
                updatedAt: new Date().toISOString(),
              },
            },
          };
        });
      },

      archiveTask: (taskId) => {
        const { activeTimer } = get();
        if (activeTimer?.taskId === taskId) return; // guarded in UI with a toast
        set((s) => {
          const task = s.tasks[taskId];
          if (!task) return s;
          return { tasks: { ...s.tasks, [taskId]: { ...task, archived: true, updatedAt: new Date().toISOString() } } };
        });
      },

      restoreTask: (taskId) => {
        set((s) => {
          const task = s.tasks[taskId];
          if (!task) return s;
          return { tasks: { ...s.tasks, [taskId]: { ...task, archived: false, updatedAt: new Date().toISOString() } } };
        });
      },

      deleteTask: (taskId) => {
        const { activeTimer } = get();
        if (activeTimer?.taskId === taskId) return;
        set((s) => {
          const task = s.tasks[taskId];
          const tasks = { ...s.tasks };
          delete tasks[taskId];
          // Deleting one occurrence of a habit is a skip: remember the date so
          // materialization never recreates it. Stopping the habit instead
          // (stopHabit) clears habitId first, so no skip is recorded.
          let habits = s.habits;
          if (task?.habitId && task.scheduledDateKey) {
            const habit = s.habits[task.habitId];
            if (habit && !habit.skippedDates.includes(task.scheduledDateKey)) {
              habits = {
                ...habits,
                [habit.id]: {
                  ...habit,
                  skippedDates: [...habit.skippedDates, task.scheduledDateKey],
                  updatedAt: new Date().toISOString(),
                },
              };
            }
          }
          return {
            tasks,
            habits,
            pendingDeletes: {
              ...s.pendingDeletes,
              [pendingDeleteKey('tasks', taskId)]: {
                kind: 'tasks',
                id: taskId,
                deletedAt: new Date().toISOString(),
              },
            },
          };
        });
      },

      clearPendingDeletes: (keys) => {
        if (keys.length === 0) return;
        set((s) => {
          const pendingDeletes = { ...s.pendingDeletes };
          for (const key of keys) delete pendingDeletes[key];
          return { pendingDeletes };
        });
      },

      // ── timer flows ───────────────────────────────────────────
      /** §4.2 write path. Returns false when a timer is already running (§9 conflict rule). */
      startTimer: (taskId) => {
        const state = get();
        if (state.activeTimer) return false;

        // Conflict check: reject a start if a running log already exists once synced.
        const runningLog = Object.values(state.logs).find((l) => l.status === 'running');
        if (runningLog) {
          writeActiveTimer({
            logId: runningLog.id,
            taskId: runningLog.taskId,
            startedAt: runningLog.startedAt ? Date.parse(runningLog.startedAt) : Date.now(),
          });
          return false;
        }

        const task = state.tasks[taskId];
        if (!task) return false;

        const now = new Date();
        const log = buildLog({
          profile: state.profile,
          task,
          status: 'running',
          entryMode: 'tracked',
          startedAt: now,
          completedAt: null,
          actualDurationSeconds: null,
          dayKey: dateKeyOf(now),
        });

        writeNewLog(log);
        // Mirror into Zustand for instant, reactive UI (§4.2).
        writeActiveTimer({ logId: log.id, taskId, startedAt: now.getTime() });
        // Starting work organises the task: it leaves the Inbox and joins
        // today's plan (it keeps any start time it already had). Carried-over
        // tasks move too, so Today reflects what is actually being worked on.
        const today = todayKey();
        if (task.inboxed || task.scheduledDateKey !== today) {
          const nowIso = now.toISOString();
          set((s) => ({
            tasks: {
              ...s.tasks,
              [taskId]: {
                ...s.tasks[taskId],
                inboxed: false,
                scheduledDateKey: today,
                updatedAt: nowIso,
              },
            },
          }));
        }
        set({ lastCompleted: null });
        haptics.light();
        return true;
      },

      /** Freeze the open segment; the paused gap is excluded from totals. */
      pauseTimer: () => {
        const state = get();
        const timer = state.activeTimer;
        if (!timer) return;
        const log = state.logs[timer.logId];
        if (!log || log.status !== 'running' || isPausedLog(log)) return;

        const segments = timerSegments(log);
        if (!segments.length) return;
        writeLogUpdate(timer.logId, {
          segments: pauseSegments(segments, new Date().toISOString()),
        });
        haptics.light();
      },

      /** Continue as a fresh segment (multiple sessions, one attempt). */
      resumeTimer: () => {
        const state = get();
        const timer = state.activeTimer;
        if (!timer) return;
        const log = state.logs[timer.logId];
        if (!log || log.status !== 'running' || !isPausedLog(log)) return;

        writeLogUpdate(timer.logId, {
          segments: resumeSegments(timerSegments(log), new Date().toISOString()),
        });
        haptics.light();
      },

      /** §4.3 — finish the timed session using its recorded timestamps. */
      stopTimer: () => {
        const state = get();
        const timer = state.activeTimer;
        if (!timer) return false;
        const log = state.logs[timer.logId];
        const task = state.tasks[timer.taskId];
        if (!log || !task) {
          writeActiveTimer(null);
          return false;
        }

        const now = new Date();
        const nowIso = now.toISOString();
        const segments = closeSegments(timerSegments(log), nowIso);
        const actualDurationSeconds = segments.length
          ? segmentsSeconds(segments, now.getTime())
          : elapsedSeconds(timer.startedAt, now.getTime());
        const suggested = suggestRating({
          status: 'completed',
          expectedMinutes: task.expectedDurationMinutes,
          actualSeconds: actualDurationSeconds,
          thresholds: state.profile.settings.defaultRatingThresholds,
        });

        writeLogUpdate(timer.logId, {
          status: 'completed',
          expectedOutcome: task.outcome ?? null,
          actualOutcome: task.actualOutcome ?? null,
          outcomeStatus: task.outcomeStatus ?? null,
          completedAt: nowIso,
          actualDurationSeconds,
          segments,
          suggestedRating: suggested,
        });
        writeActiveTimer(null);
        const tick = challengeTickPatch(get(), task, task.scheduledDateKey ?? log.dateKey);
        if (tick) set(tick);
        haptics.success();
        set({
          lastCompleted: { taskId: timer.taskId, taskTitle: task.title, at: now.getTime() },
        });
        return true;
      },

      /** Gave up partway — log becomes 'abandoned' with real elapsed time; suggests 'lazy'. */
      abandonRunning: () => {
        const state = get();
        const timer = state.activeTimer;
        if (!timer) return;
        const log = state.logs[timer.logId];
        if (!log) {
          writeActiveTimer(null);
          return;
        }

        const now = new Date();
        const nowIso = now.toISOString();
        const segments = closeSegments(timerSegments(log), nowIso);
        const actualDurationSeconds = segments.length
          ? segmentsSeconds(segments, now.getTime())
          : elapsedSeconds(timer.startedAt, now.getTime());
        writeLogUpdate(timer.logId, {
          status: 'abandoned',
          completedAt: nowIso,
          actualDurationSeconds,
          segments,
          suggestedRating: 'lazy',
        });
        writeActiveTimer(null);
        haptics.warning();
        set({ ratingSheetLogId: timer.logId });
      },

      continueLater: () => {
        const state = get();
        const timer = state.activeTimer;
        if (!timer) return;
        const log = state.logs[timer.logId];
        if (!log) {
          writeActiveTimer(null);
          return;
        }

        const now = new Date();
        const nowIso = now.toISOString();
        const segments = closeSegments(timerSegments(log), nowIso);
        const actualDurationSeconds = segments.length
          ? segmentsSeconds(segments, now.getTime())
          : elapsedSeconds(timer.startedAt, now.getTime());
        writeLogUpdate(timer.logId, {
          status: 'abandoned',
          expectedOutcome: state.tasks[timer.taskId]?.outcome ?? null,
          actualOutcome: state.tasks[timer.taskId]?.actualOutcome ?? null,
          outcomeStatus: state.tasks[timer.taskId]?.outcomeStatus ?? null,
          completedAt: nowIso,
          actualDurationSeconds,
          segments,
          suggestedRating: null,
        });
        writeActiveTimer(null);
        haptics.light();
      },

      /** Avoided entirely — a log with status 'abandoned' and no timestamps (§3 design note). */
      markNotDone: (taskId) => {
        const state = get();
        if (state.activeTimer?.taskId === taskId) return;
        const task = state.tasks[taskId];
        if (!task) return;
        const now = new Date();
        const log = buildLog({
          profile: state.profile,
          task,
          status: 'abandoned',
          entryMode: 'tracked',
          startedAt: null,
          completedAt: null,
          actualDurationSeconds: null,
          dayKey: dateKeyOf(now),
        });
        writeNewLog(log);
        haptics.warning();
        set({ ratingSheetLogId: log.id });
      },

      /** Quick-complete — done, but untimed. actualDurationSeconds stays null so no
       *  dishonest ratio is invented (§5 yields no suggestion for unmeasured work);
       *  the session can still be rated later from History. */
      markCompleteToday: (taskId) => {
        const state = get();
        if (state.activeTimer?.taskId === taskId) return false;
        const task = state.tasks[taskId];
        if (!task) return false;
        const key = dateKeyOf(new Date());
        const alreadyDone = Object.values(state.logs).some(
          (l) => l.taskId === taskId && l.dateKey === key && l.status === 'completed',
        );
        if (alreadyDone) return false;
        const now = new Date();
        const log = buildLog({
          profile: state.profile,
          task,
          status: 'completed',
          entryMode: 'manual',
          startedAt: now,
          completedAt: now,
          actualDurationSeconds: null,
          dayKey: key,
        });
        writeNewLog(log);
        // Done today means it belongs to today's plan, even if it was carried
        // over from an earlier day or started early.
        if (task.inboxed || task.scheduledDateKey !== key) {
          const nowIso = now.toISOString();
          set((s) => ({
            tasks: {
              ...s.tasks,
              [taskId]: {
                ...s.tasks[taskId],
                inboxed: false,
                scheduledDateKey: key,
                updatedAt: nowIso,
              },
            },
          }));
        }
        const tick = challengeTickPatch(get(), task, key);
        if (tick) set(tick);
        set({ lastCompleted: { taskId, taskTitle: task.title, at: now.getTime() } });
        haptics.success();
        return true;
      },

      // ── note taker ────────────────────────────────────────────
      addNote: (input) => {
        const state = get();
        const text = input.text.trim();
        if (!text) {
          // Guarded in the UI (save button disabled) — never persisted.
          throw new Error('Note text is empty');
        }
        const task = input.taskId ? state.tasks[input.taskId] : undefined;
        const nowIso = new Date().toISOString();
        // Day the note is filed under — today by default, an earlier day
        // when back-filling ("I forgot to write this yesterday"). Future
        // dates and malformed keys fall back to today; `createdAt` stays
        // the real write time so sync ordering and capture time survive.
        const today = todayKey();
        const dateKey =
          input.dateKey && /^\d{4}-\d{2}-\d{2}$/.test(input.dateKey) && input.dateKey <= today
            ? input.dateKey
            : today;
        const note: Note = {
          id: genId('note'),
          text,
          taskId: task?.id ?? null,
          // Denormalized snapshot — the note stays readable even if the
          // task is later deleted or archived (same trick as Log.taskTitle).
          taskTitle: task?.title ?? null,
          // Which day the linked task belongs to (the picker's date when linking).
          taskDateKey: task ? (input.taskDateKey ?? today) : null,
          dateKey,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        set((s) => ({ notes: { ...s.notes, [note.id]: note } }));
        haptics.light();
        return note;
      },

      deleteNote: (noteId) => {
        set((s) => {
          const notes = { ...s.notes };
          delete notes[noteId];
          // Orphan GC — the review is device-local, nothing to tombstone.
          const aiReviews = { ...s.aiReviews };
          delete aiReviews[noteId];
          return {
            notes,
            aiReviews,
            pendingDeletes: {
              ...s.pendingDeletes,
              [pendingDeleteKey('notes', noteId)]: {
                kind: 'notes',
                id: noteId,
                deletedAt: new Date().toISOString(),
              },
            },
          };
        });
      },

      // ── 30-day challenges ─────────────────────────────────────
      createChallenge: (input) => {
        const nowIso = new Date().toISOString();
        const things = input.things.map((t) => t.trim()) as [string, string, string];
        const startDateKey =
          input.startDateKey && /^\d{4}-\d{2}-\d{2}$/.test(input.startDateKey)
            ? input.startDateKey
            : todayKey();
        const challenge: Challenge = {
          id: genId('challenge'),
          title: input.title?.trim() || DEFAULT_CHALLENGE_TITLE,
          goal: input.goal.trim(),
          things,
          startDateKey,
          lengthDays: CHALLENGE_LENGTH_DAYS,
          days: {},
          createdAt: nowIso,
          updatedAt: nowIso,
          archived: false,
          tasksGenerated: true,
        };
        // The three daily things exist as ordinary tasks for the whole
        // window, so the challenge ties into the planner instead of being a
        // separate checklist ("it's not brand-new things").
        const createdTasks = challengeTasksFrom(challenge, startDateKey, nowIso);
        set((s) => {
          const challenges = { ...s.challenges };
          // One active challenge at a time — archive the previous one and
          // park its generated tasks so only the current plan stays visible.
          const archivedIds = new Set<string>();
          for (const [id, c] of Object.entries(challenges)) {
            if (!c.archived) {
              challenges[id] = { ...c, archived: true, updatedAt: nowIso };
              archivedIds.add(id);
            }
          }
          challenges[challenge.id] = challenge;
          let tasks = s.tasks;
          for (const [id, task] of Object.entries(s.tasks)) {
            if (!task.challengeId || !archivedIds.has(task.challengeId) || task.archived) continue;
            if (tasks === s.tasks) tasks = { ...s.tasks };
            tasks[id] = { ...task, archived: true, updatedAt: nowIso };
          }
          tasks = {
            ...tasks,
            ...Object.fromEntries(createdTasks.map((t) => [t.id, t])),
          };
          return { challenges, tasks };
        });
        haptics.success();
        return challenge;
      },

      updateChallenge: (challengeId, patch) => {
        const nowIso = new Date().toISOString();
        set((s) => {
          const c = s.challenges[challengeId];
          if (!c) return s;
          const things =
            patch.things && !isChallengeLocked(c)
              ? (patch.things.map((t) => t.trim()) as [string, string, string])
              : c.things;
          // Before the first check-in the three things are still editable —
          // mirror renamed things onto today/future generated tasks.
          const thingsChanged = things.some((t, i) => t !== c.things[i]);
          let tasks = s.tasks;
          if (thingsChanged) {
            const today = todayKey();
            for (const [id, task] of Object.entries(s.tasks)) {
              if (task.challengeId !== challengeId || task.challengeThingIndex == null) continue;
              if (!task.scheduledDateKey || task.scheduledDateKey < today) continue;
              const title = things[task.challengeThingIndex];
              if (!title || title === task.title) continue;
              if (tasks === s.tasks) tasks = { ...s.tasks };
              tasks[id] = { ...task, title, updatedAt: nowIso };
            }
          }
          return {
            challenges: {
              ...s.challenges,
              [challengeId]: {
                ...c,
                title: patch.title !== undefined ? patch.title.trim() || c.title : c.title,
                goal: patch.goal !== undefined ? patch.goal.trim() : c.goal,
                things,
                updatedAt: nowIso,
              },
            },
            ...(tasks !== s.tasks ? { tasks } : {}),
          };
        });
      },

      toggleChallengeThing: (challengeId, thingIndex, dateKey) => {
        const day = dateKey ?? todayKey();
        const nowIso = new Date().toISOString();
        set((s) => {
          const c = s.challenges[challengeId];
          if (!c) return s;
          // Back-fill any past day in the window; future days and days
          // outside the 30-day window stay read-only.
          if (challengeDayIndex(c, day) == null || day > todayKey()) return s;
          if (thingIndex < 0 || thingIndex >= c.things.length) return s;
          const prev = c.days[day] ?? c.things.map(() => false);
          const next = [...prev];
          const done = !next[thingIndex];
          next[thingIndex] = done;
          const days = { ...c.days };
          if (next.some(Boolean)) days[day] = next;
          else delete days[day];

          // Keep the planner in step: ticking marks that day's generated
          // task complete (untimed); unticking removes only the untimed
          // completion this toggle could have created, leaving timed work.
          const taskId = challengeTaskId(c.id, day, thingIndex);
          let tasks = s.tasks;
          let logs = s.logs;
          let pendingDeletes = s.pendingDeletes;

          if (done) {
            if (!s.tasks[taskId] && !s.pendingDeletes[pendingDeleteKey('tasks', taskId)]) {
              tasks = { ...tasks, [taskId]: challengeTaskFrom(c, thingIndex, day, nowIso) };
            }
            const alreadyDone = Object.values(s.logs).some(
              (l) => l.taskId === taskId && l.dateKey === day && l.status === 'completed',
            );
            const task = tasks[taskId];
            if (!alreadyDone && task) {
              const log = buildLog({
                profile: s.profile,
                task,
                status: 'completed',
                entryMode: 'manual',
                startedAt: new Date(),
                completedAt: new Date(),
                actualDurationSeconds: null,
                dayKey: day,
              });
              logs = { ...logs, [log.id]: log };
            }
          } else {
            const removed = Object.values(s.logs).filter(
              (l) =>
                l.taskId === taskId &&
                l.dateKey === day &&
                l.status === 'completed' &&
                l.actualDurationSeconds == null,
            );
            if (removed.length > 0) {
              logs = { ...logs };
              pendingDeletes = { ...pendingDeletes };
              for (const log of removed) {
                delete logs[log.id];
                pendingDeletes[pendingDeleteKey('logs', log.id)] = {
                  kind: 'logs',
                  id: log.id,
                  deletedAt: nowIso,
                };
              }
            }
          }

          return {
            challenges: {
              ...s.challenges,
              [challengeId]: { ...c, days, updatedAt: nowIso },
            },
            ...(tasks !== s.tasks ? { tasks } : {}),
            ...(logs !== s.logs ? { logs } : {}),
            ...(pendingDeletes !== s.pendingDeletes ? { pendingDeletes } : {}),
          };
        });
        haptics.light();
      },

      archiveChallenge: (challengeId) => {
        const nowIso = new Date().toISOString();
        set((s) => {
          const c = s.challenges[challengeId];
          if (!c) return s;
          let tasks = s.tasks;
          for (const [id, task] of Object.entries(s.tasks)) {
            if (task.challengeId !== challengeId || task.archived) continue;
            if (tasks === s.tasks) tasks = { ...s.tasks };
            tasks[id] = { ...task, archived: true, updatedAt: nowIso };
          }
          return {
            challenges: {
              ...s.challenges,
              [challengeId]: { ...c, archived: true, updatedAt: nowIso },
            },
            ...(tasks !== s.tasks ? { tasks } : {}),
          };
        });
      },

      deleteChallenge: (challengeId) => {
        const nowIso = new Date().toISOString();
        set((s) => {
          const challenges = { ...s.challenges };
          delete challenges[challengeId];
          const pendingDeletes: Record<string, PendingDelete> = {
            ...s.pendingDeletes,
            [pendingDeleteKey('challenges', challengeId)]: {
              kind: 'challenges',
              id: challengeId,
              deletedAt: nowIso,
            },
          };
          let tasks = s.tasks;
          for (const [id, task] of Object.entries(s.tasks)) {
            if (task.challengeId !== challengeId) continue;
            if (tasks === s.tasks) tasks = { ...s.tasks };
            delete tasks[id];
            pendingDeletes[pendingDeleteKey('tasks', id)] = {
              kind: 'tasks',
              id,
              deletedAt: nowIso,
            };
          }
          return { challenges, tasks, pendingDeletes };
        });
      },

      materializeChallengeTasks: () => {
        const state = get();
        const today = todayKey();
        const nowIso = new Date().toISOString();
        const created: Task[] = [];
        let challenges = state.challenges;
        for (const challenge of Object.values(state.challenges)) {
          // Archived challenges stay parked, and a challenge that already
          // generated its tasks is never regenerated (the user may have
          // deliberately deleted some or all of them).
          if (challenge.archived || challenge.tasksGenerated) continue;
          const from = challenge.startDateKey > today ? challenge.startDateKey : today;
          const lastKey = challengeDayKey(challenge, challenge.lengthDays - 1);
          if (from <= lastKey) created.push(...challengeTasksFrom(challenge, from, nowIso));
          if (challenges === state.challenges) challenges = { ...state.challenges };
          challenges[challenge.id] = { ...challenge, tasksGenerated: true, updatedAt: nowIso };
        }
        if (challenges === state.challenges) return 0;
        set((s) => ({
          tasks:
            created.length > 0
              ? { ...s.tasks, ...Object.fromEntries(created.map((t) => [t.id, t])) }
              : s.tasks,
          challenges,
        }));
        return created.length;
      },

      // ── recurring habits ─────────────────────────────────────
      createHabit: (input, opts) => {
        const nowIso = new Date().toISOString();
        const habit: Habit = {
          planningMode: input.planningMode ?? 'quick',
          priority: input.priority ?? null,
          outcome: input.outcome ?? null,
          steps: input.steps?.map((s) => ({ ...s, done: false })) ?? [],
          id: genId('habit'),
          title: input.title.trim(),
          category: input.category?.trim() || null,
          detail: input.detail?.trim() || null,
          expectedDurationMinutes: input.expectedDurationMinutes,
          scheduledStart: input.scheduledStart,
          color: input.color,
          icon: input.icon,
          daysOfWeek: normalizeDaysOfWeek(input.daysOfWeek),
          startDateKey: input.startDateKey,
          skippedDates: [],
          active: true,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        set((s) => ({ habits: { ...s.habits, [habit.id]: habit } }));
        if (opts?.linkTaskId) {
          set((s) => {
            const task = s.tasks[opts.linkTaskId!];
            if (!task) return s;
            return {
              tasks: {
                ...s.tasks,
                [task.id]: { ...task, habitId: habit.id, updatedAt: nowIso },
              },
            };
          });
        }
        get().materializeHabits();
        haptics.success();
        return habit;
      },

      updateHabit: (habitId, patch) => {
        const nowIso = new Date().toISOString();
        const today = todayKey();
        set((s) => {
          const habit = s.habits[habitId];
          if (!habit) return s;
          const next: Habit = {
            ...habit,
            ...(patch.planningMode !== undefined ? { planningMode: patch.planningMode } : {}),
            ...(patch.priority !== undefined ? { priority: patch.priority } : {}),
            ...(patch.outcome !== undefined ? { outcome: patch.outcome } : {}),
            ...(patch.steps !== undefined ? { steps: patch.steps.map((step) => ({ ...step, done: false })) } : {}),
            ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
            ...(patch.category !== undefined
              ? { category: patch.category?.trim() || null }
              : {}),
            ...(patch.detail !== undefined ? { detail: patch.detail?.trim() || null } : {}),
            ...(patch.expectedDurationMinutes !== undefined
              ? { expectedDurationMinutes: patch.expectedDurationMinutes }
              : {}),
            ...(patch.scheduledStart !== undefined
              ? { scheduledStart: patch.scheduledStart }
              : {}),
            ...(patch.color !== undefined ? { color: patch.color } : {}),
            ...(patch.icon !== undefined ? { icon: patch.icon } : {}),
            ...(patch.daysOfWeek !== undefined
              ? { daysOfWeek: normalizeDaysOfWeek(patch.daysOfWeek) }
              : {}),
            ...(patch.startDateKey !== undefined ? { startDateKey: patch.startDateKey } : {}),
            updatedAt: nowIso,
          };
          // Mirror template edits onto future occurrences. Past occurrences
          // keep their history; removed weekdays stop regenerating but any
          // already-materialized tasks stay until the user deletes them.
          let tasks = s.tasks;
          let changed = false;
          for (const [id, task] of Object.entries(s.tasks)) {
            if (task.habitId !== habitId) continue;
            if (!task.scheduledDateKey || task.scheduledDateKey < today) continue;
            if (!changed) {
              tasks = { ...s.tasks };
              changed = true;
            }
            tasks[id] = {
              ...task,
              title: next.title,
              planningMode: next.planningMode ?? 'quick',
              priority: next.priority ?? null,
              outcome: next.outcome ?? null,
              steps: next.steps?.map((step) => ({ ...step, done: task.steps?.find((s) => s.id === step.id)?.done ?? false })) ?? [],
              category: next.category,
              detail: next.detail,
              expectedDurationMinutes: next.expectedDurationMinutes,
              scheduledStart: next.scheduledStart,
              color: next.color,
              icon: next.icon,
              updatedAt: nowIso,
            };
          }
          return {
            habits: { ...s.habits, [habitId]: next },
            ...(changed ? { tasks } : {}),
          };
        });
        get().materializeHabits();
      },

      stopHabit: (habitId) => {
        const nowIso = new Date().toISOString();
        set((s) => {
          if (!s.habits[habitId]) return s;
          const habits = { ...s.habits };
          delete habits[habitId];
          // Keep every occurrence as an ordinary task; clearing habitId also
          // stops deleteTask from recording skips on a now-missing habit.
          let tasks = s.tasks;
          let changed = false;
          for (const [id, task] of Object.entries(s.tasks)) {
            if (task.habitId !== habitId) continue;
            if (!changed) {
              tasks = { ...s.tasks };
              changed = true;
            }
            tasks[id] = { ...task, habitId: null, updatedAt: nowIso };
          }
          return {
            habits,
            ...(changed ? { tasks } : {}),
            pendingDeletes: {
              ...s.pendingDeletes,
              [pendingDeleteKey('habits', habitId)]: {
                kind: 'habits',
                id: habitId,
                deletedAt: nowIso,
              },
            },
          };
        });
      },

      materializeHabits: () => {
        const state = get();
        const today = todayKey();
        const through = habitHorizonEnd(today);
        const nowIso = new Date().toISOString();
        const existing = new Set<string>();
        for (const task of Object.values(state.tasks)) {
          if (task.habitId && task.scheduledDateKey) {
            existing.add(`${task.habitId}|${task.scheduledDateKey}`);
          }
        }
        const created: Task[] = [];
        for (const habit of Object.values(state.habits)) {
          if (!habit.active || habit.daysOfWeek.length === 0) continue;
          const from = habit.startDateKey > today ? habit.startDateKey : today;
          for (const dateKey of habitOccurrences(habit, from, through)) {
            const marker = `${habit.id}|${dateKey}`;
            if (existing.has(marker)) continue;
            existing.add(marker);
            created.push(habitTaskFrom(habit, dateKey, nowIso));
          }
        }
        if (created.length === 0) return 0;
        set((s) => ({
          tasks: { ...s.tasks, ...Object.fromEntries(created.map((t) => [t.id, t])) },
        }));
        return created.length;
      },

      // ── AI review slice (device-local, plan §6.2) ───────────
      setAiEnabled: (enabled) => set({ aiEnabled: enabled }),

      saveAiReview: (review) =>
        set((s) => {
          const aiReviews = { ...s.aiReviews, [review.noteId]: review };
          // Bound the slice: keep the most recent 200 (plan §6.2).
          const ids = Object.keys(aiReviews);
          if (ids.length > 200) {
            ids
              .sort((a, b) => aiReviews[a].createdAt.localeCompare(aiReviews[b].createdAt))
              .slice(0, ids.length - 200)
              .forEach((id) => delete aiReviews[id]);
          }
          return { aiReviews };
        }),

      updateAiReviewDraft: (noteId, cardIndex, text) =>
        set((s) => {
          const review = s.aiReviews[noteId];
          if (!review) return s;
          const drafts = { ...review.drafts };
          if (text.trim()) drafts[cardIndex] = text;
          else delete drafts[cardIndex];
          return { aiReviews: { ...s.aiReviews, [noteId]: { ...review, drafts } } };
        }),

      saveReviewAnswers: (noteId, blocks) =>
        set((s) => {
          const note = s.notes[noteId];
          const review = s.aiReviews[noteId];
          if (!note || blocks.length === 0) return s;
          // Answers join the note as the user's own text, each marked so
          // provenance stays honest (plan §4.2). One atomic write; the
          // format is shared with the pre-save draft append.
          const addition = formatAnswerBlocks(blocks);
          const nowIso = new Date().toISOString();
          return {
            notes: {
              ...s.notes,
              [noteId]: { ...note, text: `${note.text}\n\n${addition}`, updatedAt: nowIso },
            },
            aiReviews: review
              ? {
                  ...s.aiReviews,
                  [noteId]: { ...review, drafts: {}, answersSavedAt: nowIso },
                }
              : s.aiReviews,
          };
        }),

      applyReviewFixesToNote: (noteId, edits) =>
        set((s) => {
          const note = s.notes[noteId];
          if (!note || edits.length === 0) return s;
          // Apply in card order, chaining on the evolving text — fixes were
          // validated against the same text the user is looking at, but a
          // spot can disappear (edited away, covered by an earlier fix in
          // this batch); a vanished spot is skipped, never re-anchored.
          let text = note.text;
          const nowIso = new Date().toISOString();
          const applied: Record<number, string> = {};
          for (const edit of edits) {
            const next = applyFixToText(text, edit.find, edit.replaceWith);
            if (next === null) continue;
            text = next;
            applied[edit.cardIndex] = nowIso;
          }
          if (Object.keys(applied).length === 0) return s;
          const review = s.aiReviews[noteId];
          return {
            notes: {
              ...s.notes,
              [noteId]: { ...note, text, updatedAt: nowIso },
            },
            aiReviews: review
              ? {
                  ...s.aiReviews,
                  [noteId]: {
                    ...review,
                    appliedFixes: { ...review.appliedFixes, ...applied },
                  },
                }
              : s.aiReviews,
          };
        }),

      // ── §3.1 manual backfill ──────────────────────────────────
      addManualLog: (input) => {
        const state = get();
        const task = state.tasks[input.taskId];
        const startedAtDate = new Date(input.startedAt);
        // Round BEFORE deriving completedAt, so the stored start/end pair and
        // the stored duration always describe the same session.
        const durationSeconds = Math.max(1, Math.round(input.durationSeconds));
        const completedAt = new Date(startedAtDate.getTime() + durationSeconds * 1000);
        const dayKey = dateKeyOf(startedAtDate);

        // Logging real work organises the task: it leaves the Inbox and joins
        // the day the work happened on (same rule as starting/completing).
        if (task?.inboxed) {
          set((s) => ({
            tasks: {
              ...s.tasks,
              [task.id]: {
                ...s.tasks[task.id],
                inboxed: false,
                scheduledDateKey: s.tasks[task.id].scheduledDateKey ?? dayKey,
                updatedAt: new Date().toISOString(),
              },
            },
          }));
        }

        // One real session must never become two log rows. If the same task
        // already has a same-day placeholder entry, absorb the backfilled
        // time into it instead of appending a duplicate:
        //   1) an untimed "Complete" check-in  → gains its actual time;
        //   2) a "Didn't do it" skip           → converted: time says otherwise.
        // A same-day *timed* session is untouched — that can be a legitimate
        // second attempt (the sheet warns before adding another one).
        const sameDay = Object.values(state.logs).filter(
          (l) => l.taskId === input.taskId && l.dateKey === dayKey,
        );
        const newerFirst = (a: Log, b: Log) =>
          (b.completedAt ?? b.startedAt ?? '').localeCompare(a.completedAt ?? a.startedAt ?? '');
        const target =
          sameDay
            .filter((l) => l.status === 'completed' && l.actualDurationSeconds == null)
            .sort(newerFirst)[0] ??
          sameDay.filter((l) => l.status === 'abandoned' && l.startedAt == null).sort(newerFirst)[0];

        if (task && target) {
          const suggested = suggestRating({
            status: 'completed',
            expectedMinutes: task.expectedDurationMinutes,
            actualSeconds: durationSeconds,
            thresholds: state.profile.settings.defaultRatingThresholds,
          });
          writeLogUpdate(target.id, {
            status: 'completed',
            entryMode: 'manual',
            startedAt: startedAtDate.toISOString(),
            completedAt: completedAt.toISOString(),
            actualDurationSeconds: durationSeconds,
            segments: [
              { startedAt: startedAtDate.toISOString(), endedAt: completedAt.toISOString() },
            ],
            suggestedRating: suggested,
          });
          const tick = challengeTickPatch(get(), task, dayKey);
          if (tick) set(tick);
          haptics.light();
          set({ ratingSheetLogId: target.id });
          return { log: get().logs[target.id], merged: true };
        }

        const log = buildLog({
          profile: state.profile,
          task,
          status: 'completed',
          entryMode: 'manual',
          startedAt: startedAtDate,
          completedAt,
          actualDurationSeconds: durationSeconds,
          dayKey,
        });
        writeNewLog(log);
        const tick = challengeTickPatch(get(), task, dayKey);
        if (tick) set(tick);
        haptics.light();
        set({ ratingSheetLogId: log.id });
        return { log, merged: false };
      },

      // ── §5 reflective rating ──────────────────────────────────
      confirmRating: (logId, rating) => {
        const state = get();
        const log = state.logs[logId];
        if (!log) return;
        const source: Log['ratingSource'] =
          log.suggestedRating == null
            ? 'user_confirmed'
            : log.suggestedRating === rating
              ? 'suggested'
              : 'user_overridden';
        writeLogUpdate(logId, { rating, ratingSource: source });
        haptics.success();
      },

      openRatingSheet: (logId) => set({ ratingSheetLogId: logId }),
      closeRatingSheet: () => set({ ratingSheetLogId: null }),
      dismissLastCompleted: () => set({ lastCompleted: null }),

      // ── settings ──────────────────────────────────────────────
      updateProfile: (patch) =>
        set((s) => ({
          profile: { ...s.profile, ...patch, updatedAt: new Date().toISOString() },
        })),

      updateThresholds: (patch) =>
        set((s) => ({
          profile: {
            ...s.profile,
            updatedAt: new Date().toISOString(),
            settings: {
              ...s.profile.settings,
              defaultRatingThresholds: {
                ...s.profile.settings.defaultRatingThresholds,
                ...patch,
              },
            },
          },
        })),

      setDailyAvailability: (dateKey, minutes) => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return;
        if (minutes !== null && (!Number.isFinite(minutes) || minutes < 0 || minutes > 1440)) return;
        set((s) => {
          const dailyAvailability = { ...s.profile.settings.dailyAvailability };
          if (minutes === null) delete dailyAvailability[dateKey];
          else dailyAvailability[dateKey] = Math.round(minutes);
          return { profile: { ...s.profile, updatedAt: new Date().toISOString(), settings: { ...s.profile.settings, dailyAvailability } } };
        });
      },

      setDailyGoalMinutes: (minutes) => {
        const normalized =
          minutes == null || !Number.isFinite(minutes) || minutes <= 0
            ? null
            : Math.min(1440, Math.max(5, Math.round(minutes)));
        set((s) => ({
          profile: {
            ...s.profile,
            updatedAt: new Date().toISOString(),
            settings: { ...s.profile.settings, dailyGoalMinutes: normalized },
          },
        }));
      },

      setNotificationPreference: (kind, enabled) => set((s) => ({
        profile: { ...s.profile, updatedAt: new Date().toISOString(), settings: {
          ...s.profile.settings,
          notificationPreferences: { ...s.profile.settings.notificationPreferences, [kind]: enabled },
        } },
      })),

      setNotificationsEnabled: async (enabled) => {
        if (!enabled) {
          set((s) => ({
            profile: {
              ...s.profile,
              updatedAt: new Date().toISOString(),
              settings: { ...s.profile.settings, notificationsEnabled: false },
            },
          }));
          return true;
        }
        const granted = await notifications.requestPermission();
        set((s) => ({
          profile: {
            ...s.profile,
            updatedAt: new Date().toISOString(),
            settings: { ...s.profile.settings, notificationsEnabled: granted },
          },
        }));
        return granted;
      },

      adoptAuthUser: (user) =>
        set((s) => {
          if (s.profile.uid === user.uid && s.profile.email === (user.email ?? null)) return {};
          const wasDefaultName = !s.profile.displayName || s.profile.displayName === 'You';
          return {
            profile: {
              ...s.profile,
              uid: user.uid,
              email: user.email ?? s.profile.email,
              displayName: wasDefaultName
                ? user.displayName || s.profile.displayName
                : s.profile.displayName,
              updatedAt: new Date().toISOString(),
            },
          };
        }),

      /**
       * Account-switch guard. The persisted store holds exactly one account's
       * data. When a DIFFERENT account signs in on this device, wipe the data
       * domain first — otherwise the first-of-session upload pass would push
       * the previous user's tasks/logs/notes into the new user's cloud tree
       * (and the UI would blend both accounts). A first-ever sign-in (null)
       * ADOPTS the local data instead — that is the local-first upload flow.
       *
       * On a switch the profile is seeded straight from the Google identity
       * (NO updatedAt stamp), so adoptAuthUser becomes a no-op afterwards and
       * the account's own cloud profile wins the LWW merge when the mirror
       * attaches. Call before startFirestoreSync so no subscription observes
       * the wipe.
       */
      claimDataOwner: (user) =>
        set((s) => {
          if (s.dataOwnerUid === user.uid) return {};
          const firstClaim = s.dataOwnerUid === null;
          return {
            dataOwnerUid: user.uid,
            ...(firstClaim
              ? {}
              : {
                  profile: {
                    ...defaultProfile(),
                    uid: user.uid,
                    email: user.email ?? null,
                    displayName: user.displayName || 'You',
                  },
                  tasks: {},
                  logs: {},
                  notes: {},
                  challenges: {},
                  habits: {},
                  aiReviews: {},
                  pendingDeletes: {},
                  activeTimer: null,
                  lastCompleted: null,
                  completionNote: null,
                  seededAt: null,
                }),
          };
        }),

      // ── landing gate ──────────────────────────────────────────
      enterApp: () => set({ hasEnteredApp: true }),
      exitToLanding: () => set({ hasEnteredApp: false }),

      setActiveTab: (tab) => set({ activeTab: tab }),
      openTaskForm: (taskId, prefillStart, prefillDateKey, breakdown) =>
        set({
          taskFormOpen: true,
          editingTaskId: taskId ?? null,
          taskFormPrefill: prefillStart ?? null,
          taskFormBreakdown: breakdown ?? false,
          taskFormDatePrefill: prefillDateKey ?? null,
        }),
      closeTaskForm: () =>
        set({ taskFormOpen: false, editingTaskId: null, taskFormPrefill: null, taskFormDatePrefill: null, taskFormBreakdown: false }),
      openManualTime: (taskId, dateKey) => set({ manualTimeOpen: true, manualTimeTaskId: taskId ?? null, manualTimeDateKey: dateKey ?? todayKey() }),
      closeManualTime: () => set({ manualTimeOpen: false, manualTimeTaskId: null, manualTimeDateKey: null }),
      openNoteTaker: (prefillTaskId, dateKey) =>
        set({ noteTakerOpen: true, noteTakerTaskId: prefillTaskId ?? null, noteTakerDateKey: dateKey ?? todayKey() }),
      closeNoteTaker: () => set({ noteTakerOpen: false, noteTakerTaskId: null, noteTakerDateKey: null }),
      openAiPlan: () => set({ aiPlanOpen: true }),
      closeAiPlan: () => set({ aiPlanOpen: false }),
      openTaskActions: (taskId, dateKey) => set({ taskActionsOpen: true, actionsTaskId: taskId, actionsDateKey: dateKey ?? (get().activeTab === 'overview' ? get().overviewDateKey : get().plannerDateKey) }),
      closeTaskActions: () => set({ taskActionsOpen: false, actionsTaskId: null, actionsDateKey: null }),
      setOverviewDate: (key) => set({ overviewDateKey: key }),
      dismissFirstRun: () => set({ isFirstRun: false }),

      // ── data management ───────────────────────────────────────
      loadDemoData: () => {
        const seed = buildSeed();
        set({
          profile: seed.profile,
          tasks: Object.fromEntries(seed.tasks.map((t) => [t.id, t])),
          logs: Object.fromEntries(seed.logs.map((l) => [l.id, l])),
          notes: Object.fromEntries(seed.notes.map((n) => [n.id, n])),
          challenges: {},
          habits: {},
          activeTimer: null,
          ratingSheetLogId: null,
          lastCompleted: null,
          completionNote: null,
          seededAt: new Date().toISOString(),
          overviewDateKey: todayKey(),
        });
      },

      resetAll: () => {
        set({
          profile: defaultProfile(),
          tasks: {},
          logs: {},
          notes: {},
          challenges: {},
          habits: {},
          aiReviews: {},
          aiEnabled: false,
          pendingDeletes: {},
          activeTimer: null,
          seededAt: new Date().toISOString(),
          ratingSheetLogId: null,
          lastCompleted: null,
          completionNote: null,
          isFirstRun: false,
        });
      },
    }),
    {
      name: 'structure-planner-v1',
      version: 10,
      storage: createJSONStorage(() => localStorage),
      // v1 → v2: tasks gain Structured-style color/icon; rotate defaults
      // over the stored order so existing plans get a coherent look.
      // v2 → v3: landing gate — existing users have already entered, so
      // they keep going straight to the app.
      // v3 → v4: notes (Note Taker) — nothing to migrate, just default in.
      // v4 → v5: AI reviews (device-local slice) — nothing to migrate.
      // v5 → v6: 30-day challenges — nothing to migrate, just default in.
      // v6 → v7: recurring habits — nothing to migrate, just default in.
      // v7 → v8: Inbox flag — existing tasks are "organised" (undefined
      // reads as false), so no data needs to move.
      // v8 -> v9: daily focus goal - existing users start with no goal.
      migrate: (persisted, version) => {
        const state = persisted as AppState & { overviewDateKey?: string; hasEnteredApp?: boolean };
        if (state.activeTab === 'today' || state.activeTab === 'overview') state.activeTab = 'week';
        if (!state.notes) state.notes = {};
        if (!state.challenges) state.challenges = {};
        if (!state.habits) state.habits = {};
        if (!state.pendingDeletes) state.pendingDeletes = {};
        if (!state.aiReviews) state.aiReviews = {};
        if (state.aiEnabled === undefined) state.aiEnabled = false;
        if (state.profile?.settings) {
          if (state.profile.settings.dailyGoalMinutes === undefined) {
            state.profile.settings.dailyGoalMinutes = null;
          }
        }
        if (version < 2 && state?.tasks) {
          const ids = Object.keys(state.tasks);
          ids.forEach((id, i) => {
            const t = state.tasks[id];
            if (!t.color) t.color = defaultColorForIndex(i);
            if (!t.icon) t.icon = defaultIconForIndex(i);
          });
        }
        if (!state.overviewDateKey) state.overviewDateKey = todayKey();
        if (state.hasEnteredApp === undefined) state.hasEnteredApp = version >= 1; // pre-landing users skip the gate
        return state;
      },
      // Persist the data domain only; UI flags stay ephemeral except the tab.
      partialize: (state) => ({
        profile: state.profile,
        dataOwnerUid: state.dataOwnerUid,
        tasks: state.tasks,
        logs: state.logs,
        notes: state.notes,
        challenges: state.challenges,
        habits: state.habits,
        aiReviews: state.aiReviews,
        aiEnabled: state.aiEnabled,
        pendingDeletes: state.pendingDeletes,
        activeTimer: state.activeTimer,
        seededAt: state.seededAt,
        hasEnteredApp: state.hasEnteredApp,
        activeTab: state.activeTab,
        overviewDateKey: state.overviewDateKey,
      }),
    }
  )
);

// ── selectors (reads are served from the local cache — §4.2) ────

export function selectTaskById(state: AppState, taskId: string | null | undefined): Task | undefined {
  return taskId ? state.tasks[taskId] : undefined;
}

// NOTE: selectors that return *derived collections* take the raw record
// (stable reference) and are meant to be used inside useMemo — calling
// them directly as Zustand selectors would allocate a new array every
// render and loop useSyncExternalStore (Zustand v5 requirement).

/** Captured-but-unorganised tasks, newest first. */
export function selectInboxTasks(tasks: Record<string, Task>): Task[] {
  return Object.values(tasks)
    .filter((t) => !t.archived && t.inboxed)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function selectSortedActiveTasks(tasks: Record<string, Task>): Task[] {
  return Object.values(tasks)
    .filter((t) => !t.archived)
    .sort((a, b) => {
      const at = a.scheduledStart ?? '99:99';
      const bt = b.scheduledStart ?? '99:99';
      if (at !== bt) return at.localeCompare(bt);
      return a.createdAt.localeCompare(b.createdAt);
    });
}

export function selectArchivedTasks(tasks: Record<string, Task>): Task[] {
  return Object.values(tasks)
    .filter((t) => t.archived)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Today's notes, newest first. Takes the raw notes record (use inside useMemo). */
export function selectTodayNotes(notes: Record<string, Note>): Note[] {
  const key = todayKey();
  return Object.values(notes)
    .filter((n) => n.dateKey === key)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Notes linked to a specific task, newest first. Takes the raw notes record. */
export function selectNotesForTask(notes: Record<string, Note>, taskId: string, dateKey: string = todayKey()): Note[] {
  return Object.values(notes)
    .filter((n) => n.taskId === taskId && n.dateKey === dateKey)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Logs grouped by day bucket, newest first. Takes the raw logs record. */
export function selectLogsByDay(logs: Record<string, Log>): Array<[string, Log[]]> {
  const map = new Map<string, Log[]>();
  for (const log of Object.values(logs)) {
    const list = map.get(log.dateKey) ?? [];
    list.push(log);
    map.set(log.dateKey, list);
  }
  return [...map.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([key, list]) => [
      key,
      list.sort((a, b) => (b.startedAt ?? b.dateKey).localeCompare(a.startedAt ?? a.dateKey)),
    ]);
}
