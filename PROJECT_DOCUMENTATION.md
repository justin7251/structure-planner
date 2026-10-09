# Structure Planner — Project Documentation

## Current implementation: Today first, with three destinations

The primary screens are Weekly, Achievements, and Settings. Weekly opens with a Today
heading and the simple flow Add task → Start → Done. One next task and a compact list
of remaining tasks lead the screen. Finished work is collapsed below that list; an empty
finished section is omitted. For later tasks live inside Weekly. Older Inbox navigation opens Weekly;
the stored inboxed flag remains compatible with existing tasks and sync.

Choose a day reveals week navigation. Tasks, Timeline, and Challenges have a switch near the top;
an active challenge has a compact progress link in the task view. Timeline shows the selected
day from 04:00 onward. An optional configured daily goal remains available. The daily availability
input and planned/remaining time arithmetic have been removed from Weekly; saved preferences
remain compatible. Planning time stays attached to task goals and steps. Weekly's quick actions align to the
right edge of the app frame. Importance uses plain words; MIT/LIT remain internal
values, selected through a star icon rather than a text prompt. New tasks default to today or the selected day. The planner date is shared across
the shell and task overlays for the session, and resets to today on reload.

Task creation uses an overlay with title-only quick capture and optional thoughtful
planning. Thoughtful tasks store an expected outcome and editable checklist, including
substeps and optional durations. The active timer shows the next actionable step. Completing
a thoughtful task records the actual result; partial results preserve the task and time log.
Achievements shows a total, selectable days, and three recent achievements rather than a
long default list. See all expands the selected period; View all history is an explicit action.
Notes and AI remain globally accessible. Note/task pickers, manual time, day details, and
week session lists now share date-scope helpers. See [docs/DATE_SCOPE_REVIEW.md](docs/DATE_SCOPE_REVIEW.md).
The UI says Make smaller steps, What do you want to finish?, and Your goal. No example
answers are displayed. This simplification has browser workflow checks; it has not been
usability-tested with a child.

Planning fields are optional for backward compatibility. Store version 10 migrates old
Today/Overview navigation to Weekly and preserves existing records. Tasks, habits, and logs
serialize their new planning/outcome fields through Firestore; daily availability is stored
in profile settings. Habit occurrences get independent step progress. Session CSV exports
include expected/actual outcomes and outcome status.

The measured bottom dock replaces independent floating offsets. New planners start empty;
the landing page, task overlays, and AI planning input contain no sample tasks or example answers.

See [README.md](README.md) for commands and [docs/PROJECT_PLAN.md](docs/PROJECT_PLAN.md)
for product intent. The architecture notes below are retained for reference; descriptions
of the old Today dashboard, Week Review mode, demo seeding, and rating-first experience
are historical and superseded by this section. There are now unit and browser workflow checks.

## 1. Project Overview

Structure Planner is a local-first, installable **daily planning PWA** in the spirit of
[structured.app](https://structured.app). It lays a day out on a 24-hour timeline, times tasks
with a timestamp-based (drift-proof) clock, and asks the user to grade how their estimate
compared with reality. The core learning loop is *planned vs actual*, not task completion.

Primary capabilities:

- **24-hour timeline** — colored blocks that can be dragged to reschedule and resized; tapping
  an empty hour pre-fills a new task at that time. Unscheduled ("Anytime") tasks appear below
  the grid (`src/components/timeline.tsx`, `src/components/timeline-row.tsx`).
- **Inbox (capture first)** — a dedicated Inbox tab saves a title-only task (`Task.inboxed`).
  Inbox tasks have no day or start time, stay off the timeline, and leave the Inbox when
  scheduled for today, tomorrow, another date, or started (`src/components/inbox-view.tsx`).
- **Week planning** — Week opens on a seven-day schedule with per-day add buttons and an Inbox
  tray for unscheduled work; tapping a task opens its actions. A Plan/Review switch keeps the
  weekly stats and notes review available without crowding scheduling (`week-planner.tsx`,
  `week-view.tsx`).
- **Adaptive Today** — a "What's next?" card suggests one unfinished task, ordered
  carried-over → today's timed → today's anytime → undated → Inbox, preferring work that fits
  the free time before the next block. It is advisory, hidden while a timer runs, and becomes
  "Nice work. What's next?" after a completion (`src/lib/suggest.ts`,
  `src/components/next-up-card.tsx`).
- **Carried-over review** — unfinished one-off tasks from earlier days appear in a distinct
  "Carried over" section with *Today / Tomorrow / Inbox* actions. Nothing auto-rolls, and
  habit/challenge occurrences are excluded so daily practice never becomes backlog. Tasks
  waiting three or more days show a small *Review* hint with their age. Starting or completing
  a carried-over task also moves it into today's plan (`today-view.tsx`).
- **Completed review** — completed tasks leave the active timeline and collect in a collapsed
  "Completed" section with tracked time and rating. When the whole plan is done, the timeline
  area becomes an "All done for today" summary (`today-view.tsx`).
- **Daily goal** — an optional tracked-time target set in Settings. Today shows a compact
  progress bar (and "Goal met" once reached); it includes the in-flight session so it moves while
  you work, and a one-time toast marks the crossing. The setting is off by default and syncs with
  the profile (`today-view.tsx`, `settings-view.tsx`).
- **Drift-proof timer with pause/resume** — elapsed time is always derived from absolute
  timestamps, never a counter. Pause closes the current timestamp segment and Resume opens a
  new one, so paused gaps are excluded and one attempt stays one log
  (`src/lib/timer/engine.ts`). App kills, refreshes, and background throttling cannot lose time.
- **Honest reflective ratings** — after a session the app suggests Excellent / Bad / Lazy from
  the actual/expected ratio and the user's threshold; the user confirms or overrides, and the
  suggestion is preserved (`src/lib/rating/suggestRating.ts`).
- **Note Taker** — quick standalone notes or notes linked to any task on any day, with optional
  AI review (`src/components/note-taker-sheet.tsx`).
- **Planning ahead** — every task has a destination: Inbox (the default for new tasks),
  Today, Tomorrow, a picked date, or "Any day"; later days show under Today → Coming up, on
  their day in Week, and in the secondary Overview.
- **Recurring habits** — repeat a task every day, on weekdays, or weekly. Occurrences are
  ordinary tasks planned 21 days ahead and regenerate as the horizon rolls
  (`src/lib/habits.ts`, `TaskFormSheet`).
- **Insights** — 14-day planned-vs-actual chart, on-plan percentage, average overrun, rating
  distribution, manual/tracked filtering, and paginated history
  (`src/components/history-view.tsx`).
- **30-day challenge** — a goal plus three fixed daily must-dos, a 30-cell progress grid with
  back-fill, streaks, and perfect-day stats (`src/components/challenge-tracker.tsx`).
- **Optional cloud sync** — Google or email/password sign-in plus per-user Firestore mirror.
  The app is fully functional signed out and offline.
- **Optional AI (BYOK)** — note review and a goal → scheduled-plan builder using the user's own
  OpenAI-compatible key. Both are off by default and call the provider directly from the browser
  (`src/lib/ai/`, `docs/ai/README.md`).

Architecture in one sentence: **a single client-rendered route backed by a persisted Zustand
store, with Firebase Auth + Firestore as an optional two-way mirror and a static-export build
target for Firebase Hosting.**

## 2. Technology Stack

| Layer | Technology | Version / notes |
| --- | --- | --- |
| Framework | Next.js (App Router) | `^16.1.1`; `output` is `standalone` by default, `export` when `STATIC_EXPORT=1` |
| UI runtime | React / React DOM | `^19.0.0`; React Compiler lint rule intentionally off |
| Language | TypeScript | `^5`, `strict: true` but `noImplicitAny: false`, path alias `@/* → ./src/*` |
| Styling | Tailwind CSS v4 + `@tailwindcss/postcss` | v4 CSS-first config in `src/app/globals.css`; no `tailwind.config.js` |
| Animation | framer-motion | `^12.23.2`; `MotionConfig reducedMotion="user"` in `app-shell.tsx` |
| Client state | Zustand + `persist` middleware | `^5.0.6`; localStorage key `structure-planner-v1`, store version `9` |
| Auth / cloud | Firebase JS SDK | `^12.18.0` — Auth + Firestore (no Realtime DB, Functions, or Storage use) |
| Dates | date-fns | `^4.1.0` |
| Toasts | sonner | `^2.0.6`, wrapped in `src/components/ui/sonner.tsx` |
| Theme | next-themes | `^0.4.6` (`ThemeProvider` in `src/components/theme-provider.tsx`) |
| Primitives | Radix UI | Dialog, AlertDialog, Label, Select, Slider, Slot, Switch |
| Icons | lucide-react | `^0.525.0`; Google logo is a local SVG component (`google-mark.tsx`) |
| Utilities | clsx, tailwind-merge, class-variance-authority | `cn()` in `src/lib/utils.ts` |
| Lint | ESLint 9 + `eslint-config-next` | core-web-vitals + TypeScript presets; `no-console` and `no-explicit-any` off |
| Package manager | Bun or npm | README uses Bun; lockfiles for both are present (`bun.lock`, `package-lock.json`) |
| Runtime | Node.js | README states Node >= 20.9 |

There is **no test framework**, **no CI configuration**, and **no backend/API route** in the
current source tree. `package.json` has no `test` script. The app is 100% client-side; there are
no `src/app/api` handlers, server actions, or SSR data fetches.

## 3. Project Structure

```text
structure-planner/
├── .env.local.example          # Firebase + AI build-time env template, with setup guide
├── .gitignore                  # ignores node_modules, .next, out, .env*.local, .firebase, logs
├── components.json             # shadcn-style component aliases/config
├── eslint.config.mjs           # flat ESLint config (Next core-web-vitals + TypeScript)
├── firebase.json               # Firestore rules path + Hosting config (public: out, SPA rewrite)
├── firestore.rules             # per-user least-privilege rules
├── next.config.ts              # standalone vs static export switch; reactStrictMode: false
├── package.json                # scripts + dependencies (app name is still the template name)
├── postcss.config.mjs          # @tailwindcss/postcss
├── tsconfig.json               # strict TS, bundler resolution, @/* alias
├── docs/
│   └── ai/README.md            # deep AI feature documentation (setup, privacy, validation)
├── public/
│   ├── manifest.json           # PWA manifest (standalone, portrait, icons)
│   ├── sw.js                   # production service worker (cache + notification click)
│   ├── robots.txt
│   ├── logo.svg
│   └── icons/                  # 192/512/maskable/apple-touch icons
├── scripts/
│   └── build-static.mjs        # cross-platform STATIC_EXPORT=1 → next build → ./out
└── src/
    ├── app/
    │   ├── layout.tsx          # root metadata/viewport, Geist fonts, providers, Toaster
    │   ├── page.tsx            # the only route → <AppGate />
    │   ├── globals.css         # Tailwind v4 theme tokens, app frame, reduced motion
    │   └── animations.css      # in-house enter/exit utilities (no tw-animate-css)
    ├── components/
    │   ├── app-gate.tsx        # splash → Landing or AppShell
    │   ├── landing.tsx         # marketing page, Google/email auth, demo entry
    │   ├── auth-provider.tsx   # auth listener, account guard, sync lifecycle
    │   ├── app-shell.tsx       # tabs, FABs, sheets, timer card, SW registration
    │   ├── today-view.tsx      # week strip, timeline, notes, coming-up, carried-over review
    │   ├── inbox-view.tsx      # dedicated capture + Inbox rows (schedule/start)
    │   ├── next-up-card.tsx    # adaptive "what's next" suggestion
    │   ├── timeline.tsx        # 24h grid: drag, resize, long-press, tap-to-create
    │   ├── timeline-row.tsx    # "Anytime" task row style
    │   ├── week-view.tsx       # Plan/Review switch; weekly dashboard + notes panel
    │   ├── week-planner.tsx    # seven-day schedule + Inbox tray
    │   ├── overview-view.tsx   # secondary month calendar + selected-day plan and notes
    │   ├── challenge-tracker.tsx # 30-day challenge: goal, 3 daily things, grid, stats
    │   ├── history-view.tsx    # stats, ratings, 14-day chart, paginated day groups
    │   ├── settings-view.tsx   # account, notifications, daily goal, AI key, thresholds, export, reset
    │   ├── task-form-sheet.tsx # create/edit task
    │   ├── task-actions-sheet.tsx
    │   ├── manual-time-sheet.tsx
    │   ├── note-taker-sheet.tsx
    │   ├── notes-section.tsx / note-card.tsx
    │   ├── ai-review-sheet.tsx
    │   ├── ai-plan-sheet.tsx
    │   ├── rating-sheet.tsx / rating-ui.tsx
    │   ├── log-row.tsx / week-strip.tsx
    │   ├── active-timer-card.tsx
    │   ├── exit-to-landing.tsx
    │   ├── google-mark.tsx / theme-provider.tsx
    │   └── ui/                 # button, dialog/full-screen modal, input, label, select,
    │                           # slider, sonner, switch, textarea, alert-dialog
    ├── hooks/
    │   ├── use-ticker.ts       # useMounted + cosmetic timer tick
    │   ├── use-sync.ts         # manual "sync now" + toasts
    │   ├── use-task-reminders.ts
    │   └── use-daily-reminder.ts
    ├── lib/
    │   ├── ai/provider.ts      # prompts, HTTP/SSE transport, validation, fixes
    │   ├── ai/review-client.ts # BYOK key custody, usage cap, review cache
    │   ├── ai/plan-client.ts   # goal payload, plan request, task mapping
    │   ├── firebase/config.ts  # lazy Firebase app/Auth/Firestore, authDomain workaround
    │   ├── firebase/auth.ts    # redirect Google, email/password, reset, watchAuth
    │   ├── sync/firestore-sync.ts # pull/push, tombstones, LWW, local-only reconcile
    │   ├── timer/engine.ts     # elapsed from timestamps + pause/resume segments
    │   ├── timer/firestoreWriters.ts # local store write mirror helpers
    │   ├── rating/suggestRating.ts
    │   ├── format.ts           # duration, clock, day keys/labels, time of day
    │   ├── challenge.ts        # 30-day window math, streaks, perfect-day stats
    │   ├── habits.ts           # repeat rules, horizon, occurrence materialization
    │   ├── logs.ts             # per-day log folds and color dots
    │   ├── task-style.ts       # colors, icons, deterministic defaults
    │   ├── suggest.ts          # "what's next" ranking + available time
    │   ├── seed.ts             # two weeks of demo history
    │   ├── export.ts           # JSON / CSV builders + download
    │   ├── id.ts / utils.ts
    │   ├── haptics/{index,web}.ts
    │   └── notifications/{index,web}.ts
    ├── store/
    │   ├── use-app-store.ts    # persisted data + UI state + actions + selectors
    │   └── use-auth-store.ts   # ephemeral auth status/session/sync state
    └── types/
        └── index.ts            # Task, Habit, Log/TimerSegment, Note, Profile, ActiveTimer, inputs, TabId
```

Other root artifacts worth knowing: `out/` is generated by static export, `.next/` is the build
cache, `.firebase/` holds Hosting deploy cache, `deploy.log` and `server.log` are local logs, and
`src.zip` / `tsconfig.tsbuildinfo` are untracked local artifacts.

## 4. Application Flow

### 4.1 Boot and gating

1. `src/app/layout.tsx` loads the Geist font variables, application metadata/viewport, wraps the
   tree in `ThemeProvider`, `AuthProvider`, and `Toaster`, and renders `children`.
2. `src/app/page.tsx` renders only `<AppGate />`.
3. `AppGate` (`src/components/app-gate.tsx`) waits for two conditions:
   - `useMounted()` — avoids hydration mismatch while Zustand rehydrates from localStorage.
   - `useAuthStore().status !== 'loading'` — avoids flashing Landing while Firebase restores a
     redirect session.
   It shows a splash during that window, then renders `AppShell` when
   `status === 'signedIn' || hasEnteredApp`, otherwise `Landing`.
4. "Back to start" (`ExitToLandingButton`) clears `hasEnteredApp`; signed-in users first confirm
   and are signed out, signed-out users leave directly (data stays on device).

### 4.2 Landing and authentication

`src/components/landing.tsx` is the signed-out, first-visit surface:

- **Continue with Google** → `startGoogleSignIn()` in `src/lib/firebase/auth.ts`; always a
  full-page `signInWithRedirect` on hosted deployments; `signInWithPopup` on
  loopback hosts to avoid cross-domain redirect storage failures.
- **Try the live demo** → `useAppStore().enterApp()`; `AppShell` then calls `ensureSeeded()`.
- **Email & password** → `startEmailSignIn` / `startEmailSignUp`, plus `sendPasswordReset`.
- All failures are written to `useAuthStore().error` and shown persistently in
  `SignInErrorCard`, with actions to open the email form, continue without sign-in, or dismiss.
- If Firebase env vars are missing (`isFirebaseConfigured === false`), auth buttons explain the
  missing setup and the demo still works.

`AuthProvider` (`src/components/auth-provider.tsx`) owns the single `watchAuth` subscription:

- On `signedIn`: `claimDataOwner(user)` runs **before** sync starts. This is the account-switch
  guard — local data is wiped if it belongs to another uid; then `adoptAuthUser(user)` copies
  uid/email/name (only replacing the default "You"), and `startFirestoreSync(uid, ...)` begins.
- On `signedOut`: sync stops, auth store returns to `signedOut`, and local data remains.
- `dataOwnerUid` in the persisted store records whose data the device mirrors.

### 4.3 App shell, views, and sheets

`AppShell` (`src/components/app-shell.tsx`) provides:

- Tab bar: **Today**, **Inbox**, **Week**, **Insights** (`history`), **Settings**.
  **Overview** is secondary, opened from Today's date header or Week's *Month* button.
- Global `ActiveTimerCard` while a timer runs.
- FAB cluster: Add task (`fab-add-task`), Note Taker (`fab-add-note`), AI plan builder
  (`fab-ai-plan`, only when AI is enabled). The cluster hides while a sheet or timer occupies the
  screen.
- All full-screen modals: `TaskFormSheet`, `TaskActionsSheet`, `ManualTimeSheet`,
  `NoteTakerSheet`, `AiPlanSheet`, `AiReviewSheet` (opened from the note surfaces), and
  `RatingSheet`.
- Post-mount recovery: `ensureSeeded()` then `reconcile()`.
- Notification schedulers: `useTaskReminders()` and `useDailyReminder()`.
- Production-only service-worker registration with a single reload on `controllerchange`.

View summaries:

- **Today** (`today-view.tsx`): `NextUpCard` (adaptive suggestion; hidden while a timer
  runs), `WeekStrip`, a "Carried over" review for unfinished earlier-day one-offs, 24-hour
  `Timeline` (completed work excluded), "Anytime" rows, a collapsed "Completed" review,
  "Coming up" tasks for later days, `NotesSection` (today's notes, newest first), sync action,
  and the back-to-landing control. The empty plan offers *Plan a task* and *Open Inbox*.
  The header summary shows tracked/planned time, done/left counts, and daily-goal progress when
  a goal is configured. When every task planned for today is done, the timeline area shows an
  "All done for today" summary instead.
- **Inbox** (`inbox-view.tsx`): dedicated title-only capture, Inbox task rows with quick
  *Today* and *Start*, and a link to Week. Opening a task exposes *Today / Tomorrow / Pick date*
  scheduling in its action tiles plus the usual edit/archive/delete actions.
- **Week** (`week-view.tsx` + `week-planner.tsx`): defaults to the seven-day plan (per-day add,
  task rows, Inbox tray); the *Review* switch reveals the weekly dashboard cards, 6-week
  sparkline, 7-day progress grid, and notes panel with All / Week / Day scope (`NoteCard`).
- **Overview** (`overview-view.tsx`): secondary month calendar with per-day color dots from
  `foldColorDotsByDay`, selected-day plan, add-task-for-day action, and that day's notes.
- **Insights** (`history-view.tsx`): stats, rating distribution, 14-day expected-vs-actual SVG
  chart, manual-entry toggle, day groups paged 30 days at a time (`DAY_PAGE`).
- **Settings** (`settings-view.tsx`): theme, account + authorized-domain help, notification
  permission, daily tracked-time goal, rating threshold slider, AI enable/key/usage, JSON/CSV
  export, archived tasks, demo data, reset, sign out.

### 4.4 Task lifecycle

1. Capture or create. The Inbox tab's capture field takes a title only and calls
   `captureInboxTask` (30-minute default estimate, `inboxed: true`, no day/start). Full
   planning uses `openTaskForm()` (FAB, empty timeline tap, Week day, Overview day, or Coming up),
   which collects title, optional detail/category, day choice, duration, start time, color,
   and icon. `addTask` / `addTasks` persist into `tasks`. Inbox tasks are organised by
   `scheduleInboxTask` (defaults to today) or by starting a timer, which clears `inboxed`.
2. `selectSortedActiveTasks()` filters archived tasks and sorts by `scheduledStart` (undated
   tasks last in the Today model). The timeline positions blocks by scheduled start and
   `expectedDurationMinutes`.
3. Tap/long-press a block or row → `TaskActionsSheet`: Complete, Start, Edit, Note, Log time,
   Skip ("not done"), Move to Inbox, Archive, Delete, related notes, recent sessions. For an
   Inbox task the primary tiles become *Today / Tomorrow / Pick date*.
4. Completing (untimed, or Done after a tracked session) writes the log and removes the task
   from the active plan; it appears in Today's collapsed "Completed" section with its tracked
   time and any rating. When every task planned for today is done, the timeline area becomes
   an "All done for today" summary.
5. Unfinished one-off tasks whose day has passed surface under Today → "Carried over"
   (newest missed day first). *Today* keeps the same start time and assigns today; *Tomorrow*
   keeps the time and moves the day; *Inbox* removes the day/time and sets `inboxed`. There is
   no automatic rollover. Tasks waiting three or more days carry a small *Review* hint so
   repeatedly postponed work gets a deliberate decision. Starting or completing the task also
   assigns it to today.
6. Archiving sets `archived`; deletion removes the record and writes a tombstone.
7. Later-day tasks remain visible in "Coming up", on their day in Week, and in Overview.

### 4.5 Timer and rating flow

1. `startTimer(taskId)` refuses if any timer/log is already running (`activeTimer` or a
   `status: 'running'` log). It creates a `Log` with `status: 'running'`, `startedAt = now`
   and one open `segments` entry, writes it locally, and mirrors `activeTimer`.
2. `ActiveTimerCard` recomputes elapsed from the log's segments, crossing one-shot
   notification thresholds. It offers Done, Pause/Resume, and Abandon.
3. `pauseTimer()` closes the open segment (`endedAt = now`); elapsed freezes. `resumeTimer()`
   appends a fresh open segment. One attempt stays one log; the paused gap is excluded.
4. `stopTimer()` closes any open segment, sums segment durations, sets `completed`,
   `completedAt`, `actualDurationSeconds`, and a `suggestedRating`; it clears the timer and
   opens `RatingSheet`.
5. `abandonRunning()` sets `abandoned` with the summed segment time and suggested `lazy`.
6. `markNotDone(taskId)` creates an `abandoned` log with no timestamps ("avoided entirely").
7. `markCompleteToday(taskId)` creates an untimed `completed` log (`actualDurationSeconds` stays
   null), so no fake ratio is produced; it refuses a second completion of the same task/day.
8. `confirmRating(logId, rating)` records `ratingSource` as `suggested`, `user_confirmed`, or
   `user_overridden` and writes through `writeLogUpdate`.
9. `reconcile()` on app load repairs a mismatched `activeTimer` by clearing it or restoring it
   from the running log — this is the killed-app recovery path. A restored log whose last
   segment is closed comes back paused.

### 4.6 Notes and AI flow

- Note Taker (`note-taker-sheet.tsx`): quick note or linked-to-any-task note, day picker with
  30-day lookback. `addNote` trims text, resolves the task snapshot, clamps the filing date to
  today or earlier, and writes `Note`.
- Note review (`ai-review-sheet.tsx`): works on an unsaved draft or a saved note. It loads via
  `requestReview`, shows 1–3 findings as a guided stack or 4+ as a report, supports applying
  individual fixes, "Apply all", typed answers, and autosaved answer drafts. Applied fixes and
  saved answers never happen without an explicit user tap; draft applies never touch the store.
- Plan builder (`ai-plan-sheet.tsx`): input → loading → preview / error. `requestPlan` enforces
  the goal/date/duration validation, preview groups by day with checkboxes, and
  `planTasksToInputs` maps accepted drafts into one `addTasks` batch.

### 4.7 Sync and offline flow

- The Zustand store is the source of truth. `persist` writes the data domain (profile,
  `dataOwnerUid`, tasks, logs, notes, challenges, habits, `aiReviews`, `aiEnabled`, tombstones, timer, seed
  state, `hasEnteredApp`, tab) to `localStorage` under `structure-planner-v1`.
- When signed in, `startFirestoreSync` attaches `onSnapshot` listeners and a store subscriber
  that pushes dirty records. Remote writes are merged with last-write-wins clocks:
  `updatedAt` for tasks/notes/challenges/habits/profile, `syncedAt` for logs.
- Firestore's `persistentLocalCache` + `persistentMultipleTabManager` provides IndexedDB
  persistence and offline write replay.
- Deletions are explicit tombstones in `users/{uid}/deletions` (`kind_id` doc ids) so another
  device cannot resurrect a deleted item.
- `syncNow(uid)` runs an online check, pull, and push when the user taps sync; failures are
  surfaced via toasts but never block local use.

### 4.8 PWA behavior

- `public/sw.js` precaches the shell, purges old caches on activate, serves `/_next/static/*`
  cache-first, and uses network-first for navigations with a cached-shell fallback. Cache name
  must be bumped per release (`structure-planner-v31` currently).
- Notifications go through `src/lib/notifications/web.ts`, preferring
  `ServiceWorkerRegistration.showNotification` and falling back to `new Notification`; `tag`
  coalesces repeated reminders.
- Notification tap focuses an existing window or opens `/` (`notificationclick`).
- Development never registers the service worker, so hot reloads are not served stale.

## 5. Business Logic

### 5.1 Day keys and dates

All day bucketing is device-local, not UTC:

- `todayKey()` / `tomorrowKey()` / `dateKeyOf()` produce `yyyy-MM-dd` in local time.
- `parseDayKey(key)` must be used for day keys; it constructs local midnight
  (`new Date(y, m-1, d)`). Parsing a date-only key with `parseISO` would anchor UTC and shift a
  day west of Greenwich (`src/lib/format.ts`).
- `friendlyDayLabel` is past-oriented (Today / Yesterday / Mon 25 Aug); `planDayLabel` is
  future-oriented (Today / Tomorrow / weekday / Fri 25 Sep).
- Task day semantics: `inboxed == true` means Inbox (no day, off Today); otherwise
  `scheduledDateKey == null` means legacy "Any day" (stays on Today until done), and any date
  value means the task belongs to that date. `scheduledStart == null` means
  unscheduled/Anytime. New tasks default to Inbox; choosing a day chip organises them.

### 5.2 Task selection and ordering

`selectSortedActiveTasks(tasks)` excludes `archived`, then sorts by `scheduledStart`, treating
null as `'99:99'` (last). `selectInboxTasks` returns active `inboxed` tasks newest-first.
`selectArchivedTasks`, `selectTodayNotes`, `selectNotesForTask`, and `selectLogsByDay` provide
the other shared views. On Today, later-day tasks are separated into "Coming up" rather than
drawn on today's timeline, and Inbox tasks live in the dedicated Inbox tab (never on the
timeline or under Anytime). The Week plan groups active tasks by `scheduledDateKey` and shows
Inbox work in its tray. Unfinished earlier-day one-offs appear in a "Carried over" review
(newest first); tasks with a `habitId` or `challengeId` are excluded so missed daily
occurrences do not accumulate as backlog. A carried-over task waiting three or more days shows
a *Review* badge with its age (no extra state — the scheduled date is the clock). Completed
tasks for today are excluded from the Timeline and Anytime list and collected in a collapsed
"Completed" section (count, tracked time, rating); when no active task remains, the timeline
area shows the "All done for today" summary.

`suggestNextTask` (`src/lib/suggest.ts`) ranks unfinished tasks: carried over (scheduled
before today) → today's timed → today's anytime → undated → Inbox, then by start time and
creation time. Any completed log marks the task done. "Time available" is the gap to the next
timed block (including the suggested task's own start) or 22:00; when at least 15 minutes
are free it prefers a task whose estimate fits. Missed habit/challenge occurrences are not
suggested as carried-over work. The suggestion is advisory, returns null while a timer
runs, and never mutates state. Challenge-generated tasks carry `challengeId`
and `challengeThingIndex` but are otherwise ordinary tasks and follow the same selectors.

### 5.3 Timer invariant

```ts
segmentsSeconds(segments, now) = Σ max(0, (endedAt ?? now) - startedAt) / 1000
```

No elapsed counter is stored. Each `Log` may carry `segments: TimerSegment[]`; pause closes
the open segment, resume appends a new one, and completion closes it. Old logs and
quick-completes have no segments and fall back to `startedAt`/`completedAt`. `useTicker` only
forces re-renders; `ActiveTimerCard` also recomputes on visibility/focus. This makes the clock
immune to JS suspension. The persisted `activeTimer` (`logId`, `taskId`, first `startedAt` in
epoch ms) is the recovery anchor; a last-closed segment means "paused".

### 5.4 Rating suggestion

```ts
ratio = actualSeconds / (expectedMinutes * 60)

abandoned                      → 'lazy'
expected <= 0 or actual null   → null   (no fair suggestion)
ratio <= 1.0                   → 'excellent'
ratio <= badThreshold          → 'bad'  (default badThreshold = 1.5)
else                           → 'lazy'
```

The suggestion is stored in `Log.suggestedRating`; the final `rating` and `ratingSource` are
separate fields. The Settings slider tunes `badThreshold` (nominally 1.1×–3.0×). A null
suggestion still allows manual rating, recorded as `user_confirmed`.

### 5.5 Manual backfill merge rule

`addManualLog` computes `completedAt = startedAt + rounded duration` (duration at least 1s) and
buckets the log by `dateKeyOf(startedAt)`. To prevent one real session producing two rows, it
absorbs the time into an existing same-day placeholder when present:

1. a completed but untimed entry (`actualDurationSeconds == null`), or
2. a not-attempted abandoned entry (`startedAt == null`).

A same-day **timed** session is left alone (it may be a legitimate second attempt; the UI warns).
The merged path returns `{ log, merged: true }` and opens the rating sheet.

### 5.6 Notes rules

- Text is trimmed and empty notes are rejected (the UI also disables save).
- `dateKey` is clamped: future or malformed keys fall back to today, allowing back-fill but not
  future filing.
- `createdAt` is the real write time; `dateKey` is the filing bucket.
- `taskTitle` and `taskDateKey` are denormalized snapshots so notes survive task rename/delete.
- Deleting a note also deletes its device-local `aiReviews` entry and writes a `notes` tombstone.

### 5.7 Insights math

- **On plan %** = completed timed logs with a positive estimate and `ratio <= 1`, divided by all
  such logs, rounded.
- **Avg overrun** = mean `actual / expected` across the same set.
- **Tracked** = sum of actual seconds across completed timed logs.
- **Sessions** = all non-running logs; manual count is shown separately.
- **Trend chart** scans a 14-day window (`WINDOW_DAYS`) and sums planned vs actual for completed
  timed sessions per day. The list is paged at `DAY_PAGE = 30` day groups, newest first.

### 5.8 Reminders

- **Task reminders** (`use-task-reminders.ts`): 10 minutes before a scheduled task start
  (`REMIND_BEFORE_MIN = 10`), only when notifications are enabled and permission is granted.
  Timers are local `setTimeout`s, rebuilt when the plan changes.
- **Daily check-in** (`use-daily-reminder.ts`): at local 20:00 (`REMINDER_HOUR = 20`), once per
  day (guarded by `structure-planner-daily-reminder`), and only when there is a gap: no logged
  work today or no plan for tomorrow (`eveningGaps()`). Tagged per day to coalesce.
- **Missed-evening catch-up**: because scheduling is `setTimeout`-only, an evening check that
  never ran (tab/PWA closed at 20:00) is delivered on the next app open before 20:00, checked
  against the day that just ended — yesterday's log and today's plan (`morningGaps()`), with
  morning-specific copy. `structure-planner-daily-reminder-evening` records the last evening the
  app was actually open after 20:00, so a used evening skips the morning catch-up; brand-new
  installs with no prior-day data are never nagged about "yesterday".
- Notifications fire only after the user explicitly enables them; `setNotificationsEnabled`
  requests permission and returns the result.

### 5.9 AI limits and validation

- Daily cap: `DAILY_REVIEW_CAP = 20` shared by review and plan, stored in
  `structure-planner:ai:usage`, reset per local calendar day. Only successful provider responses
  increment it.
- Saved reviews are bounded to `MAX_STORED_REVIEWS = 200`, oldest evicted.
- Review payload: note text max 4000 chars, card max 240, fix max 200, find phrase max 15 words.
- Plan payload: goal trimmed to 800 chars, max 40 tasks, durations integer 5–240 minutes, dates
  `YYYY-MM-DD` and not before today, start time `HH:mm` or omitted, titles/details/categories
  truncated to their documented caps. Invalid tasks are dropped; no usable tasks triggers one
  stricter retry.
- Prompt/transport versions: review `PROMPT_VERSION = 4`, plan `PLAN_PROMPT_VERSION = 1`,
  `TRANSPORT_VERSION = 2` (SSE with stall timeout).
- Transport: one stall timeout (`NEXT_PUBLIC_AI_TIMEOUT_MS`, default 30s), overall cap 3×, one
  silent retry after timeout, one validation retry, graceful fallback for non-streaming relays.
- Error codes surfaced by `ReviewError`: `config`, `network`, `auth`, `provider`, `validation`,
  plus timeout messaging.

### 5.10 Export and data management

- `buildExportJson` emits `{ app: 'structure-planner', exportVersion: 1, exportedAt, tasks,
  logs, notes }`, mirroring Firestore doc shapes.
- `buildExportCsv` sorts logs by `dateKey` then `startedAt` and emits fixed columns:
  `date, started_at, completed_at, task, task_id, status, expected_min, actual_min, rating,
  entry_mode`.
- `downloadTextFile` uses a Blob + object URL and revokes it after 1 second.
- `loadDemoData` replaces the dataset with `buildSeed()` (two weeks of tasks/logs/notes);
  `resetAll` clears everything and marks `seededAt` so auto-seed does not run again.
- `ensureSeeded` auto-seeds only when signed out, no timer/tasks exist, and `seededAt` is unset;
  signed-in users never receive demo data.

### 5.11 30-day challenges

- One active challenge at a time; starting a new one archives the previous one (history kept,
  archived challenges are not rendered) and archives its generated tasks.
- A challenge is a goal plus exactly three daily "things", a `startDateKey`, and a 30-day window
  (`CHALLENGE_LENGTH_DAYS`). `days` stores only dates with at least one tick as
  `[boolean, boolean, boolean]` keyed by local `yyyy-MM-dd`; clearing all three removes the key.
- Starting a challenge materializes the three things as ordinary `Task`s for every day of the
  window (`challengeTasksFrom` in `src/lib/challenge.ts`). Each carries `challengeId` and
  `challengeThingIndex` and deterministically uses the id from `challengeTaskId`, so devices
  generate matching docs instead of duplicates. They are unscheduled ("Anytime") 15-minute
  tasks, so timers, logs, reminders, sync, and the timeline all work unchanged.
- Completion is two-way: ticking a thing checks that day's generated task complete (an untimed
  manual log), and completing the task (quick-complete, timer stop, or manual backfill) ticks the
  matching thing. Unticking removes only the untimed completion it could have created; timed
  sessions stay. `materializeChallengeTasks()` back-fills the current window for challenges that
  predate generated tasks, but never resurrects a challenge whose tasks were all deleted.
- Editing a challenge before the first check-in mirrors renamed things onto today/future
  generated tasks. Deleting a challenge deletes its generated tasks (with tombstones); archiving
  parks them as archived tasks.
- Window math lives in `src/lib/challenge.ts` (`challengeDayIndex`, `challengeDayKey`,
  `challengeDayProgress`, `challengeStats`). Day keys use `parseDayKey`/`dateKeyOf`, never
  `parseISO`.
- Any past day inside the window can be back-filled by tapping it in the 30-cell grid; future
  days and days outside the window are read-only.
- The three things lock after the first check-in (`isChallengeLocked`); the title and goal stay
  editable. This keeps every "perfect day" comparable across the challenge.
- Stats: completed (3/3) days, partial (1–2/3) days, total ticks, current streak ending today or
  yesterday, and best streak. Future days are ignored so an empty tomorrow never breaks a streak.
- The tracker renders at the top of Overview (`ChallengeTracker` → `OverviewView`).

### 5.12 Recurring habits

- A habit is a template (`users/{uid}/habits/{habitId}`), not a task. `daysOfWeek` uses JS
  weekday numbers (0 = Sunday … 6 = Saturday); the task form exposes Once / Every day /
  Weekdays / Weekly and stores the matching set (`ALL_DAYS`, `WEEKDAYS` in `src/lib/habits.ts`).
- `materializeHabits()` creates ordinary `Task` occurrences carrying `habitId`, starting at
  `max(today, startDateKey)` and rolling `HABIT_HORIZON_DAYS = 21` days ahead. It dedupes by
  `habitId|dateKey`, so it is safe to run on every app load, foreground return, and habit edit.
- Occurrences are normal tasks: timers, logs, reminders, and sync all work unchanged.
- Editing a recurring task updates the template and mirrors the template fields onto future
  occurrences (`scheduledDateKey >= today`). Past occurrences keep their history.
- Deleting one occurrence records the date in `skippedDates`, so materialization never
  recreates it. Choosing "Once" (or "Stop repeating") removes the template and clears
  `habitId` on every occurrence — the tasks stay as one-offs.
- Changing the repeat rule does not delete already-materialized future occurrences on removed
  weekdays; delete those individually (each deletion is a skip).
- Habits sync like the other collections (fifth mirror kind, `updatedAt` LWW, tombstones).

## 6. Database & APIs

### 6.1 Local persistence

| Data | Location | Notes |
| --- | --- | --- |
| App data + UI state | `localStorage` key `structure-planner-v1` | Zustand `persist`, version `9`, JSON storage |
| AI API key | `localStorage` key `structure-planner:ai:key` | Device-local; never persisted in Zustand, exported, or synced |
| AI daily usage | `localStorage` key `structure-planner:ai:usage` | Local-day counter |
| Daily reminder guard | `localStorage` key `structure-planner-daily-reminder` | Last check-in day (evening or morning catch-up) |
| Evening reminder guard | `localStorage` key `structure-planner-daily-reminder-evening` | Last evening the app was open after 20:00 |
| Firestore offline cache | IndexedDB via `persistentLocalCache` | Multi-tab manager enabled |
| Service worker cache | Cache Storage `structure-planner-v31` | Version must be bumped per release |

Store migrations are handled in the `persist` options (`version: 9`): v1→v2 adds colors/icons,
v2→v3 marks existing users as already entered, v3→v4 adds notes, v4→v5 adds AI reviews, v5→v6
adds 30-day challenges, v6→v7 adds recurring habits, v7→v8 adds the Inbox flag (undefined
reads as `false`, so existing tasks stay organised), and v8 -> v9 adds the optional daily goal
setting (null = off). `partialize` persists the data domain plus
`activeTab`; transient UI flags stay in memory.

### 6.2 Firestore model

```text
users/{uid}                     Profile: uid, displayName, email, createdAt, settings, updatedAt
users/{uid}/tasks/{taskId}      Task
users/{uid}/logs/{logId}        Log (one row per attempt)
users/{uid}/notes/{noteId}      Note
users/{uid}/challenges/{challengeId} Challenge
users/{uid}/habits/{habitId}    Habit (recurring task template)
users/{uid}/deletions/{kind_id} Tombstone: kind, id, deletedAt
```

Document adaptation lives in `src/lib/sync/firestore-sync.ts`:
`taskToDoc` / `taskFromDoc`, `logToDoc` / `logFromDoc`, `noteToDoc` / `noteFromDoc`,
`challengeToDoc` / `challengeFromDoc`, `habitToDoc` / `habitFromDoc`, `profileToDoc`. Logs use
`syncedAt` as the merge clock; tasks/notes/challenges/habits/profile use `updatedAt`.
`newerRemote` implements the comparison, and `applyRemote*` functions skip pending tombstones.

Security rules (`firestore.rules`):

- Authenticated owners may read/write `users/{uid}` and any nested subcollection.
- Every other path in the database is denied (`allow read, write: if false`).
- `isOwner(uid)` requires `request.auth != null && request.auth.uid == uid`.

Deploy rules with `firebase deploy --only firestore:rules` (or paste into the console).

### 6.3 Sync algorithm

`startFirestoreSync(uid, { freshSession })`:

1. `pullOnce(uid)` reads tasks/logs/notes/challenges/habits/deletions incrementally using per-kind pull
   marks with a 5-minute skew margin (`PULL_SKEW_MARGIN_MS`), applies newer remote docs via LWW,
   applies remote deletions, and reconciles local-only docs.
2. `pushAll(uid)` collects dirty docs by comparing against `pushedClocks`, filters out docs
   covered by tombstones, batches writes under `PUSH_BATCH = 450`, and writes tombstones.
3. `onSnapshot` listeners keep tasks/logs/notes/challenges/habits/deletions/profile live; store
   subscription pushes changes after local edits.
4. `handleExternalDeletions` drops local docs deleted elsewhere unless a newer local edit or
   pending tombstone exists.
5. `reconcileLocalOnly` handles docs that exist locally but are absent remotely after a clean
   sync cutoff, preventing stale resurrection.
6. `stopFirestoreSync()` detaches listeners, subscription, and resets sync state.
7. `syncNow(uid)` returns `{ ok, reason, pushed, pulled }`; `useSyncNow` wraps it with toasts.

The sync layer never gates local writes. Cloud failure degrades to local-only behavior.

### 6.4 External API: AI provider

There is no project-owned server. Both AI features call an OpenAI-compatible
`POST /v1/chat/completions` endpoint directly from the browser:

- Endpoint default: `https://api.openai.com/v1/chat/completions`
  (`NEXT_PUBLIC_AI_API_URL`).
- Model default: `gpt-4o-mini` (`NEXT_PUBLIC_AI_MODEL`).
- Auth: `Authorization: Bearer <user key>` from localStorage.
- Request requires `model`, `messages`, `temperature`, and
  `response_format: { type: 'json_object' }`; streaming is preferred.
- Response handling: SSE stream, JSON-body fallback, markdown-fence stripping, schema validation,
  one stricter retry on unusable output.
- CORS must allow the app origin. The key never leaves the browser except to the configured
  provider.

### 6.5 Firebase Auth

- Providers: Google (redirect only) and Email/Password.
- Google redirect always reports `redirect | sent | error | null` outcomes via `SignInOutcome`.
- `authDomainForHost()` rewrites `authDomain` to the current host when it ends in `.web.app`, so
  the redirect auth iframe stays same-origin and is not blocked by third-party storage policies.
- `watchAuth` is the only auth listener; it normalizes Firebase users with `toAuthUser`.
- Password minimum is enforced in the landing UI (6 characters); reset uses
  `sendPasswordResetEmail`.

## 7. Configuration

### 7.1 Environment variables

All are build-time (`NEXT_PUBLIC_*`) and inlined by Next.js; restart/rebuild after changes.

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | For auth/sync | — | Firebase Web API key |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | For auth/sync | — | Usually `<project>.firebaseapp.com` |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | For auth/sync | — | Firestore project id |
| `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` | No | — | Present for SDK config completeness |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | No | — | Present for SDK config completeness |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | For auth/sync | — | Firebase Web app id |
| `NEXT_PUBLIC_AI_API_URL` | No | `https://api.openai.com/v1/chat/completions` | OpenAI-compatible endpoint |
| `NEXT_PUBLIC_AI_MODEL` | No | `gpt-4o-mini` | Model for both AI features |
| `NEXT_PUBLIC_AI_TIMEOUT_MS` | No | `30000` | Stall timeout; overall cap is 3× |

`isFirebaseConfigured` requires apiKey, authDomain, projectId, and appId. Missing config leaves
the app fully usable locally. The AI key is **not** an env var; it is entered in Settings.

### 7.2 Build modes

- **Default**: `next build` with `output: 'standalone'` for local/container server hosting.
- **Static export**: `STATIC_EXPORT=1 node scripts/build-static.mjs` (or `npm run build:static`)
  sets the env var cross-platform and writes `./out` for Firebase Hosting or any static host.
- `firebase.json` serves `out`, ignores dotfiles/node_modules, rewrites all URLs to
  `/index.html`, and references `firestore.rules`.

### 7.3 Scripts

| Command | Behavior |
| --- | --- |
| `npm run dev` / `bun run dev` | `next dev -p 3000` |
| `npm run build` | `next build` then copies static assets into `.next/standalone` |
| `npm run build:static` | Cross-platform static export to `out/` |
| `npm run deploy` | Static export then `firebase deploy --only hosting` |
| `npm run start` | Runs `.next/standalone/server.js` via Bun, logs to `server.log` |
| `npm run lint` | `eslint .` |

### 7.4 PWA configuration

`public/manifest.json`: name "Structure Planner", short name "Planner", `display: standalone`,
`orientation: portrait`, theme `#059669`, icons 192/512/maskable. `layout.tsx` sets matching
metadata and `viewport` (including theme color and viewport-fit for safe areas). The service
worker is registered only in production, updates on visibility/hourly, and forces one reload
when a new worker takes control.

### 7.5 Theming

`src/app/globals.css` defines light/dark OKLCH tokens under `:root` and `.dark`, Tailwind v4
`@theme inline` mappings, a rounded font stack, the centered `.app-frame` (phone width, expanding
to 64rem at `md`), and a global reduced-motion override. `src/app/animations.css` provides all
enter/exit utilities in-house; no `tw-animate-css` dependency exists.

## 8. Development Guide

### 8.1 First run

```bash
bun install          # or: npm install  (Node >= 20.9)
bun run dev          # or: npm run dev
```

Open `http://localhost:3000`. Without Firebase env vars, use **Try the live demo**; the app
auto-seeds two weeks of history when entering signed-out with no data.

### 8.2 Optional Firebase setup

1. Create a project at the Firebase console.
2. Register a Web app and copy the config into `.env.local` (start from
   `.env.local.example`).
3. Enable **Google** and **Email/Password** providers under Authentication.
4. Add the serving hostname (no scheme or port) under Authentication > Settings > Authorized domains.
5. Create Firestore.
6. Publish `firestore.rules` (console or `firebase deploy --only firestore:rules`).
7. Restart dev; env vars are read at boot.

### 8.3 Optional AI setup

1. Settings → AI assistance → enable.
2. Paste an OpenAI-compatible key (stored only in this browser).
3. Optionally override endpoint/model/timeout via `.env.local` and rebuild.

See `docs/ai/README.md` for privacy, validation, transport, and troubleshooting details.

### 8.4 Production and deploy

```bash
# server/standalone
npm run build
npm run start

# fully static (no server, free Hosting tier)
npm run build:static
firebase deploy --only hosting
# combined
npm run deploy
```

After the first deploy, add the Hosting domain (e.g. `your-project.web.app`) to Firebase
Authorized domains. `README.md` recommends Hosting headers for `/sw.js` (`no-cache`) and
`/_next/**` (immutable); the committed `firebase.json` currently contains only the Firestore,
public dir, ignore, and rewrite configuration.

### 8.5 Code conventions

- Client components use `'use client'`; all app data access goes through Zustand selectors and
  actions, not direct Firestore reads in views.
- Firestore writes from the app flow through the store and sync layer; the exceptions are the
  small mirror helpers in `src/lib/timer/firestoreWriters.ts`.
- Use `dateKeyOf` / `todayKey` / `parseDayKey` for day keys; never compare raw ISO timestamps to
  day strings.
- Keep elapsed time derived from timestamps; do not introduce stored counters.
- Use `formatDuration`, `deltaLabel`, and `friendlyDayLabel` / `planDayLabel` instead of
  hand-formatting dates.
- UI text is user-facing and non-technical; keep the calm, honest tone.
- Prefer existing shared primitives (`Button`, `FullScreenModal`, `RatingChip`, `LogRow`,
  `TaskTimelineRowStyle`, `cn`) over new one-off implementations.
- Comments explain invariants and non-obvious decisions, not syntax.

### 8.6 Verification

There is no automated test suite. Before considering a change complete:

1. `npm run lint` (or `bun run lint`).
2. Type-check through the Next build or `npx tsc --noEmit`.
3. Manually exercise the affected flow in `npm run dev`:
   - task create/edit/day assignment,
   - timer start → stop → rating → history,
   - manual log merge,
   - notes (standalone, linked, back-dated) and AI review/plan if configured,
   - sign-in redirect, sync, and offline reload,
   - Insights stats and chart,
   - production static build + service worker update path when touching PWA files.

### 8.7 Troubleshooting quick reference

- **Unstyled app / unknown Tailwind at-rules**: ensure `postcss.config.mjs` exists and clear
  `.next` while the dev server is stopped.
- **Missing modules after a partial install**: delete `node_modules/.package-lock.json` and
  `.next`, then reinstall (README has the full Windows-safe reset).
- **Sign-in bounces back**: check authorized domains, enabled providers, and Firebase env vars;
  the landing error card names the origin to add.
- **AI `auth` error**: key/endpoint mismatch; **CORS**: use a browser-friendly endpoint;
  **timeouts**: raise `NEXT_PUBLIC_AI_TIMEOUT_MS`; **validation**: choose a model that honors
  `json_object`.
- **PWA stuck after deploy**: bump the `CACHE` name in `public/sw.js`; navigations already
  bypass the HTTP cache.

## 9. Known Issues

1. **`npm run build` is not Windows-safe.** It uses POSIX `cp -r` in `package.json`
   (`"build": "next build && cp -r .next/static ... && cp -r public ..."`). On Windows
   `cmd.exe`/PowerShell this fails. Use `npm run build:static` or a POSIX shell, or make the copy
   step cross-platform (as `scripts/build-static.mjs` already is). The `start` script also assumes
   Bun and POSIX redirection/`tee`.
2. **README drift — Prisma/SQLite does not exist.** `README.md` notes a legacy
   `db/custom.db` / `prisma/schema.prisma` API route, but neither directory, an API route, nor
   Prisma dependencies exist in the tree. Treat that note as stale.
3. **No tests, no CI.** There is no test framework, test script, or workflow. Regressions in
   timer math, sync merging, rating logic, and AI validation rely on manual verification.
4. **Large monolithic modules.** `src/lib/sync/firestore-sync.ts` (~1,200 lines),
   `src/store/use-app-store.ts` (~1,080 lines), and `src/components/ai-review-sheet.tsx`
   (~1,100 lines) concentrate unrelated responsibilities and are hard to review or test in
   isolation.
5. **Firestore rules are per-user but broad.** `users/{uid}/{subcollection}/{document=**}` grants
   full read/write to any nested collection under the user's tree. That is acceptable for
   owner-only data but does not constrain document shape or which subcollections may exist.
6. **BYOK key security is inherent to the design.** The AI key lives in `localStorage` and is
   sent from the browser, so any XSS or malicious extension can read it. There is no server-side
   key vault or proxy, and provider CORS must be trusted.
7. **`reactStrictMode: false` and relaxed TypeScript/lint.** `noImplicitAny: false`,
   `@typescript-eslint/no-explicit-any: off`, and `no-console: off` are deliberate but reduce
   static safety. The React Compiler rule is also off (labeled experimental).
8. **Service-worker cache version is manual.** `structure-planner-v31` must be bumped on each
   release; forgetting it can leave installed PWAs on stale chunks despite the network-first
   navigation strategy.
9. **README/`firebase.json` mismatch on Hosting headers.** README documents `Cache-Control`
   headers for `/sw.js` and `/_next/**`, but the committed `firebase.json` does not include a
   `headers` block. The service worker still bypasses the HTTP cache for navigations and
   revalidates `sw.js` via `updateViaCache: 'none'`, but the documented headers are absent.
10. **Untracked local artifacts in the workspace.** `src.zip`, `out/`, `.next/`, `deploy.log`,
    and `server.log` are present locally; `src.zip` is untracked and should not be committed.
    `.next`, `out`, logs, `.firebase`, and `*.tsbuildinfo` are ignored.
11. **Demo auto-seed is implicit for signed-out first use.** Entering the app signed out with no
    data seeds two weeks of history automatically (`ensureSeeded`), not only when the demo button
    is pressed. This is intentional but can surprise users expecting an empty planner; Settings
    → Reset clears it.
12. **Notifications are best-effort web scheduling.** `setTimeout`-based reminders only run while
    the page is alive; they do not survive a closed tab/app and are not a push-notification
    service. OS/browser throttling can delay them.
13. **No import path for the JSON export.** `buildExportJson` produces a re-importable shape, but
    there is no import UI or store action yet; export is one-way.
14. **AI draft reviews are not cached.** Only saved reviews are content-hash cached; reviewing an
    edited draft consumes a new daily request (documented behavior, but easy to hit the cap).
15. **The package name and version still reflect the template.** `package.json` is named
    `nextjs_tailwind_shadcn_ts` at `0.2.1`; this is cosmetic but confusing for tooling and
    release metadata.

## 10. AI Development Instructions

This section is for future AI agents working in this repository.

### 10.1 Hard constraints

- **Do not modify application source as part of a documentation task.** Documentation changes
  belong only in markdown files (this file, `README.md`, `docs/**`).
- **Do not change the data model or Firestore schema without an explicit request.** Changes to
  `src/types/index.ts`, doc adapters, and `firestore.rules` are cross-cutting and must be paired
  with a store migration and backward-compatible sync handling.
- **Never commit secrets.** The AI key, `.env.local`, and any Firebase credentials must stay out
  of git. Do not print key values in logs or docs.
- **Preserve the local-first invariant.** Local writes must never wait on the network. Firestore
  is a mirror, not a dependency.
- **Preserve timestamp-based timing.** Do not introduce a stored elapsed counter or an interval
  that accumulates time.
- **Preserve the reflective rating contract.** Suggestions are advisory; always keep
  `suggestedRating`, `rating`, and `ratingSource` distinct and never auto-confirm a rating.
- **Respect single-route architecture.** The app is deliberately one route (`/`) behind
  `AppGate`; do not add app routes without discussing the Capacitor/static-export implications.

### 10.2 Where to make changes

| Task | Primary files |
| --- | --- |
| Task fields / task form | `src/types/index.ts`, `src/store/use-app-store.ts`, `src/components/task-form-sheet.tsx`, `src/components/timeline.tsx`, `src/components/task-actions-sheet.tsx` |
| Timer or recovery | `src/lib/timer/engine.ts`, `src/lib/timer/firestoreWriters.ts`, `src/store/use-app-store.ts`, `src/components/active-timer-card.tsx` |
| Rating rules | `src/lib/rating/suggestRating.ts`, `src/components/rating-sheet.tsx`, `src/components/rating-ui.tsx`, `src/components/log-row.tsx` |
| Notes | `src/components/note-taker-sheet.tsx`, `src/components/notes-section.tsx`, `src/components/note-card.tsx`, store note actions |
| Challenges / habits | `src/lib/challenge.ts`, `src/lib/habits.ts`, `src/components/challenge-tracker.tsx`, store challenge/habit actions |
| AI review | `src/lib/ai/provider.ts`, `src/lib/ai/review-client.ts`, `src/components/ai-review-sheet.tsx`, `docs/ai/README.md` |
| AI plan | `src/lib/ai/provider.ts`, `src/lib/ai/plan-client.ts`, `src/components/ai-plan-sheet.tsx`, `docs/ai/README.md` |
| Sync / Firestore | `src/lib/sync/firestore-sync.ts`, `src/lib/firebase/config.ts`, `firestore.rules`, `src/types/index.ts` |
| Auth | `src/lib/firebase/auth.ts`, `src/lib/firebase/config.ts`, `src/components/auth-provider.tsx`, `src/components/landing.tsx`, `src/store/use-auth-store.ts` |
| Views / navigation | `src/components/app-shell.tsx`, `today-view.tsx`, `inbox-view.tsx`, `week-view.tsx`, `week-planner.tsx`, `overview-view.tsx`, `history-view.tsx`, `settings-view.tsx` |
| PWA / deploy | `public/sw.js`, `public/manifest.json`, `next.config.ts`, `scripts/build-static.mjs`, `firebase.json` |

### 10.3 Change protocol

1. **Locate the source of truth.** For behavior, read the store action and the lib function
   before touching UI. Views are mostly presentational; most rules live in `src/lib/` and
   `use-app-store.ts`.
2. **Check date handling.** Any new date logic must use local day keys and `parseDayKey`; test
   around local midnight and in a non-UTC timezone.
3. **Check sync compatibility.** New persisted fields need:
   - a default in initial state,
   - a `persist` migration step if existing users must be upgraded,
   - inclusion/exclusion in `partialize`,
   - doc mapping and LWW clock handling if synced.
4. **Check AI validation and privacy.** New AI input fields must be added to the payload caps,
   prompt, validation, and `docs/ai/README.md` privacy notes. Never send the API key anywhere but
   the configured endpoint, and never persist it in the store or export.
5. **Check offline and update behavior.** Verify the feature works with no network, with
   Firestore unconfigured, and after a refresh/reopen (persisted state). If it touches cached
   assets, bump the service-worker cache version.
6. **Verify.** Run `npm run lint` and a type-check/build; then manually walk the changed flow in
   dev, including a signed-out demo path. There are no automated tests to fall back on.
7. **Keep docs truthful.** If behavior changes, update this file and the relevant README section.
   Prefer describing what the code actually does over aspirational behavior. If you find stale
   documentation, correct it rather than copying it.

### 10.4 Style guardrails

- Match existing TypeScript/React conventions, import ordering, and Tailwind class patterns.
- Use existing UI primitives and shared helpers; avoid duplicate date/duration formatting.
- Keep interactions touch-first: respect safe-area insets, long-press semantics, and reduced
  motion.
- Do not add comments that restate code; comment invariants and surprising decisions only.
- Do not add dependencies without checking whether an existing package already covers the need
  (there is no `tw-animate-css`, no chart library, and no test library by design).
- Keep user-facing copy calm, direct, and non-technical.
