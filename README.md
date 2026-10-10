# Structure Planner

A local-first planner for turning available time into focused work and visible achievements.
The [project plan](docs/PROJECT_PLAN.md) records the product direction.

## Current workflow

- **Weekly:** opens on **Today**, putting unfinished work first: one next task and compact
  rows for the rest. Finished work stays collapsed after the task list. Tasks, Timeline,
  and Challenges have a switch near the top. Timeline starts at 04:00. Tasks
  without a day live in **For later** here; there is no separate Inbox screen.
- **Achievements:** see a finished-task total, a day-by-day view, and three recent achievements.
  Tap a day or See all for more detail. Full history is available through an explicit action.
- **Settings:** account/sync, time alerts, reminders, AI, appearance, exports, and data controls.

Notification settings include separate switches for upcoming tasks (10 minutes before),
start reminders, completion follow-ups (15 minutes after the planned end), daily check-ins
(noon, 5pm and 8pm, plus planning reminders), and timer alerts. The main switch turns all
notifications off while keeping these choices. Completed work is excluded from reminders;
simultaneous prompts are grouped, and delivered prompts are remembered across refreshes.
Web reminders need a running app and browser permission; returning to the app checks the
latest missed prompts rather than replaying every earlier alert.

The main flow is **Add task → Start → Done**. The **+** button opens a compact overlay
with today or the selected day chosen by default. Save a quick task immediately, or choose
**Make smaller steps** and answer **What do you want to finish?**
Steps can have estimates and substeps; child durations are counted once. AI can suggest
a draft checklist for review. A star icon opens the user-chosen importance options; the app
does not infer importance from a task name. Schedule/repeat options stay in expandable
sections. Time estimates belong to tasks; Weekly has no daily time-budget counter.
The UI uses plain words rather than MIT/LIT labels.

Note links and manual time pickers show tasks from their chosen day. Task-detail notes
show that day, and sessions show that week. See the [date-scope review](docs/DATE_SCOPE_REVIEW.md)
for the findings, compatibility rules, and regression coverage.

During execution, **Do this now** highlights the next step. Progress and timestamp-based
timer sessions survive refreshes. Larger tasks finish with a simple review: **I finished it**,
**I did some of it**, or **I did something different**. Partial results keep the task open. Quick tasks
can be completed directly, including without a timer.

Add note, AI, the compact timer, and navigation share one bottom dock. In Weekly, the
three quick actions align to the app's right edge. New planners start
empty; the UI contains no preset task examples. Existing saved work is preserved.

## Checks

Checks were run with Node 24:

```sh
npm test
npm run lint
npx tsc --noEmit
npm run build:static
```

With the local app running, `npm run test:browser` runs the core workflow in an isolated
headless Chrome/Edge profile and captures phone/desktop screenshots under `.planner-check/`.
Set `CHROME_PATH` if the browser is not in its standard Windows install location.
AI provider requests and live Firebase sync require separate configured-service checks.

## Quick start

```bash
bun install        # or: npm install (Node >= 20.9)
bun run dev        # or: npm run dev
```

Open http://localhost:3000. First-time visitors see the landing page; **Try the live demo**
seeds two weeks of sample history so you can explore instantly.

> The app is fully functional without any Firebase configuration — it just stays
> local-only, and sign-in buttons explain what's missing.

## Firebase setup (Google sign-in + Firestore sync)

Follow these steps once; they unlock **Sign in with Google** on the landing page and
per-user cloud sync. The same checklist lives in `.env.local.example`.

### 1. Create a Firebase project

Go to [console.firebase.google.com](https://console.firebase.google.com) and create a project
(analytics is optional).

### 2. Register a Web app and copy the config

Project settings (gear icon) → **Your apps** → **Web app** (`</>`) → register it, then copy
the `firebaseConfig` values.

Create your env file and paste them in:

```bash
cp .env.local.example .env.local
```

```dotenv
NEXT_PUBLIC_FIREBASE_API_KEY=...
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=...
NEXT_PUBLIC_FIREBASE_PROJECT_ID=...
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=...
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=...
NEXT_PUBLIC_FIREBASE_APP_ID=...
```

**Restart the dev server** afterwards — these variables are read at boot.

### 3. Enable Google sign-in and Email/Password

Firebase console → **Authentication** → **Sign-in method** → enable:

- **Google** — the one-tap button on the landing page.
- **Email/Password** — the "email & password" form ("Or sign in with email &
  password" on the landing). Practical for devices where Google refuses the
  account entirely, e.g. supervised child accounts (Family Link). Passwords
  need at least 6 characters; "Forgot password" sends a Firebase reset email
  to that address.

### 4. Add your domain to Authorized domains

**Authentication** > **Settings** > **Authorized domains**: add the hostname you use,
for example `localhost` (without `http://` or `:3000`) or your deployment hostname.
For local development Google sign-in opens a popup; allow popups for localhost.
Hosted deployments retain the redirect flow. Localhost uses a popup to avoid
cross-domain redirect recovery failures caused by browser storage restrictions.

### 5. Create the Firestore database

**Firestore Database** → **Create database** (production or test mode both work — the rules
below are what actually govern access).

### 6. Publish the security rules

Copy [`firestore.rules`](./firestore.rules) into **Firestore Database → Rules** and click
**Publish** (or `firebase deploy --only firestore:rules` if you use the CLI). The rules grant
each signed-in user access to *only* their own tree:

```
users/{uid}              — profile doc (displayName, email, settings)
users/{uid}/tasks/{id}   — task blocks
users/{uid}/logs/{id}    — timer sessions & reflections
```

Everything else in the project is unreachable from clients.

### How sync behaves

- The Zustand store stays the local-first source of truth; a subscription pushes every
  change to Firestore (fire-and-forget, batched first upload of local-only docs).
- `onSnapshot` listeners apply remote changes back with last-write-wins resolution
  (`updatedAt` / `syncedAt` clocks).
- Firestore's persistent local cache (IndexedDB, multi-tab) queues writes made offline and
  replays them on reconnect.
- Failures degrade gracefully: worst case you lose cloud sync, never local functionality.

## AI assistance (optional, bring your own key)

Two optional, **off-by-default** features use **your own** OpenAI-compatible API key
(BYOK): **note review** (flags unclear wording, grammar, and spelling) and the **plan
builder** (Sparkles FAB → turns a goal into dated sessions). Calls go directly from the
browser to the configured endpoint — there is no shared key or server.

Enable it in **Settings → AI assistance**, then paste a key. The key is stored only in
this browser (`localStorage`, `structure-planner:ai:key`) and is never synced. Review and
plan share one URL/model, set at build time via `NEXT_PUBLIC_AI_API_URL`,
`NEXT_PUBLIC_AI_MODEL`, and `NEXT_PUBLIC_AI_TIMEOUT_MS`, and a daily cap of 20 AI requests
applies to both.

Full documentation — setup, privacy, validation rules, transport/retries, error codes,
performance, and troubleshooting — lives in **[`docs/ai/README.md`](./docs/ai/README.md)**.

## Production build

```bash
bun run build
bun run start                          # serves .next/standalone via bun
# npm users: NODE_ENV=production node .next/standalone/server.js
```

## Deploy to Firebase Hosting (static, free tier)

The planner is 100% client-side (local-first store + Firebase JS SDK), so it deploys as a
**fully static site** — no server, no Blaze plan needed. `npm run build:static` runs a
static export that writes the site to `out/`.

### 1. `firebase init hosting` — the right answers

| Prompt | Answer |
| --- | --- |
| What do you want to use as your public directory? | **`out`** (not `public` — `public/` only holds icons/manifest; the app itself isn't there) |
| Configure as a single-page app (rewrite all urls to /index.html)? | **Yes** |
| Set up automatic builds with GitHub? | No (unless you want CI) |
| File `out/index.html` already exists. Overwrite? | **No** (only appears if you init after building) |

Already ran init with different answers? Just edit `firebase.json` — it should look like:

```json
{
  "hosting": {
    "public": "out",
    "ignore": ["firebase.json", "**/.*", "**/node_modules/**"],
    "rewrites": [{ "source": "**", "destination": "/index.html" }],
    "headers": [
      {
        "source": "/sw.js",
        "headers": [{ "key": "Cache-Control", "value": "no-cache" }]
      },
      {
        "source": "/_next/**",
        "headers": [{ "key": "Cache-Control", "value": "max-age=31536000, immutable" }]
      }
    ]
  }
}
```

The `/sw.js` no-cache rule matters: the service worker must revalidate on every visit so
updates reach installed PWAs. `/_next/**` files are content-hashed, so immutable caching is
safe.

### 2. Build & deploy

```powershell
npm run build:static     # static export → ./out  (reads .env.local, bakes NEXT_PUBLIC_* in)
firebase deploy --only hosting
# or both in one go:
npm run deploy
```

### 3. After first deploy — allow sign-in on the new domain

Firebase console → **Authentication → Settings → Authorized domains** → add your hosting
domain (e.g. `your-project.web.app`). Google sign-in fails with `auth/unauthorized-domain`
until you do (see the Firebase setup section above for details).

> Alternative: **Firebase App Hosting** (`firebase init apphosting`) runs the full Next.js
> server (SSR + API routes) via Cloud Run — but it requires the Blaze plan and adds nothing
> for this app, since the planner never calls the server.

## Troubleshooting

**Sign-in bounces back to the landing page — especially a child's Google account (Family
Link, under-13)** — Google itself restricts **supervised child accounts**: it refuses
third-party sign-in until a parent approves the app, and often blocks it entirely. The
flow returns to the site **without a session**, so the app shows the landing page again.
From v12 the app explains what happened instead of failing silently: a red explanation
card appears right under the sign-in buttons (message + what to do + the raw Firebase
error code, when Google returns one), and the same explanation is shown if the account
is restricted, the browser blocks storage/cookies, or the redirect came back empty. The
card also has a *Use email instead* button that jumps straight to the email form. Your
options, in order of simplicity:

1. **Skip sign-in on the child's device** — tap *Continue without sign-in* on the error
   card (or *Try the live demo*). The app is local-first: plans, timers, logs and notes
   live in that browser's storage and work fully offline. This is usually all a child
   needs.
2. **Approve the app for the supervised account** in Google's Family Link / the child's
   account settings ("Third-party apps & access"), then sign in again. Availability is
   decided by Google, not by this app.
3. **Use an adult's Google account** on that device if you specifically want Firestore
   sync (data then follows that account across devices).
4. **Use email & password instead** — tap *Use email instead* on the error card (or
   *Or sign in with email & password* on the landing) and create an account (needs
   **Email/Password** enabled in Firebase Console →
   Authentication → Sign-in method). This path is handled entirely by your own Firebase
   project and is not affected by Family Link restrictions.

Also check the usual suspects if the card mentions them: the hosting domain must be in
**Firebase Console → Authentication → Settings → Authorized domains** (see the deploy
section below), and Google sign-in must be enabled as a provider.

**Dev server warns `Unknown at rule: @apply / @theme / @custom-variant / @utility` (and the
app renders unstyled)** — Tailwind's PostCSS plugin did not run, so the raw Tailwind v4
at-rules reached the bundler's CSS parser. Two independent causes, both easy to fix:

1. **`postcss.config.mjs` missing from the project root.** Builds before v9 never shipped
   it, and without it Tailwind v4 is not applied at all. Restore it (it ships in the v9+
   zip) — its entire content is:

   ```js
   const config = {
     plugins: ["@tailwindcss/postcss"],
   };

   export default config;
   ```

2. **Stale `.next` dev cache** — e.g. a `next build` ran while `next dev` was live, or the
   cache survived an interrupted session. Symptoms: dev serves raw at-rules even though
   `postcss.config.mjs` is present. `next build` output is unaffected (it always
   recompiles); only dev reuses the corrupted incremental state.

Either way the recovery is the same:

```powershell
# stop the dev server first (Ctrl+C), then:
Remove-Item -Recurse -Force .next     # clear stale dev cache
npm install                           # syncs node_modules with the shipped lockfile
npm run dev
```

Your tasks/logs/notes live in the **browser's** localStorage/IndexedDB — deleting `.next`
or `node_modules` never touches them.

**Animations are in-house, zero third-party packages** — all enter/exit transition
utilities (`animate-in/out`, `fade-*`, `zoom-*`, `slide-*`, accordion + caret-blink
keyframes) are implemented in `src/app/animations.css` using Tailwind v4 primitives only
(`@property`, `@theme`, `@utility`). The class names are identical to the ones shadcn/ui
components use, so components don't change. `Module not found: Can't resolve
'tw-animate-css'` can no longer occur in this project — if you ever see it, you are running
an older copy.

**`Module not found: Can't resolve '<some other package>'`** — `node_modules` is out of
sync with `package.json` (partial install or a *failed/partial* delete). Note that after a
partial delete npm may say `up to date` while files are physically missing, because it
trusts the hidden lockfile (`node_modules\.package-lock.json`) instead of the disk. Repair
in place (no deletion needed):

```powershell
# stop the dev server first (Ctrl+C in its terminal), then:
Remove-Item node_modules\.package-lock.json -Force   # OK if this errors "not found"
Remove-Item -Recurse -Force .next                    # clear stale build cache
npm install                                          # rescans disk, restores everything missing
npm run dev
```

If that still fails, do a full clean reset:

```powershell
# 1. stop the dev server (Ctrl+C), close VSCode, then kill leftover node processes:
taskkill /F /IM node.exe
# 2. delete (close VSCode first — its file watcher locks node_modules):
Remove-Item -Recurse -Force node_modules
#    still "being used by another process"? rename instead — rename usually works even
#    when delete is blocked; delete the folder after a reboot:
Rename-Item node_modules node_modules_old
# 3. reinstall fresh:
npm install
npm run dev
```

**npm `allow-scripts` warnings** (`@prisma/client`, `sharp`, `es5-ext`, …) — these packages
ship optional install scripts that npm now holds for approval. The app runs fine without
running them; approve later with `npm approve-scripts <pkg>` if you want native-speed
binaries (sharp/prisma engines) rebuilt locally.

**Do NOT run `npm audit fix --force`** — it force-bumps packages to new major versions and
can break the build. The audit findings live in dev tooling chains and don't block dev or
build.

## Notes

- **Single route** — the whole app lives at `/` (landing ⇄ app is a state gate, not
  routing), keeping the surface ready for a future Capacitor wrapper.
- **Google sign-in** uses a popup on loopback hosts (`localhost`, `127.0.0.1`, `[::1]`)
  and a full-page redirect on hosted deployments. Popup failures show a retry hint;
  a missing redirect session does not identify a Family Link restriction.
- **Back to the start page** — a door icon sits on the Today header and a *Back to start*
  button on the Settings header; both always return to the landing page. Signed-out users
  (demo/local mode) leave directly — data stays on the device. Signed-in users confirm a
  sign-out first (cloud data is untouched; signing back in restores it).
- **Plan ahead** — the task form offers *Inbox / Today / Tomorrow / Pick a date / Any day*,
  and new tasks start on **Inbox** so scheduling is never required. Tasks planned for later
  days show under **Today → Coming up**, on their day in the **Week** plan, and in **Overview**
  (opened from the Today date header or Week's *Month* button). *Any day* keeps the pre-v14
  behavior (task stays on Today's timeline until done) so existing plans never move. *Inbox* is
  different: captured tasks have no day at all and stay off Today until you schedule or start them.
- **Repeat** — the task form's Repeat chips turn a task into a habit: *Once / Every day /
  Weekdays / Weekly*. The selected day becomes the start day, and occurrences roll three weeks
  ahead. Deleting one occurrence skips that date; *Stop repeating* keeps the tasks as one-offs.
- **Demo data** — Settings → Data can load a demo dataset or reset everything. Demo data
  is never seeded for signed-in users, so a fresh cloud account starts clean.
- **Prisma/SQLite** (`db/custom.db`, `prisma/schema.prisma`) is present for the legacy API
  route; the planner itself doesn't depend on it.
