# AI assistance

Structure Planner ships two optional AI features. Both are **off by default**, both use
**your own** OpenAI-compatible API key (BYOK), and both call the provider **directly from
the browser** — there is no shared key and no server in the middle.

| Feature | Where | What it does |
| --- | --- | --- |
| **Note review** | Pen FAB → note → *Review*, or the review button on a saved note | Flags unclear wording, grammar, and spelling; suggests concrete fixes. Nothing changes until you apply or save an answer. |
| **Plan builder** | Sparkles FAB (`fab-ai-plan`) | Turns a plain-language goal into dated, concrete sessions you review before adding. |

Turning the AI switch off hides both actions. The app remains fully usable without AI.

---

## Quick start

1. Open **Settings → AI assistance** and turn the switch on.
2. Paste an API key from the provider shown in Settings.
3. Trigger either feature:
   - **Plan**: tap the **Sparkles FAB**, describe the goal, press **Generate plan**, untick
     anything you don't want, then **Add N tasks to plan**.
   - **Review**: write or open a note and tap **Review**.

The key and the enable switch are **per device**. Nothing is sent until you enable AI and
start an action.

---

## Configuration

AI calls are configured at **build time** through `NEXT_PUBLIC_*` env vars (Next.js inlines
them into the client bundle). Change `.env.local`, then restart the dev server or
rebuild/redeploy.

| Variable | Default | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_AI_API_URL` | `https://api.openai.com/v1/chat/completions` | OpenAI-compatible chat-completions endpoint. |
| `NEXT_PUBLIC_AI_MODEL` | `gpt-4o-mini` | Model used by **both** note review and plan generation. |
| `NEXT_PUBLIC_AI_TIMEOUT_MS` | `30000` | Longest **silence** tolerated from the provider before one attempt is aborted. Overall cap is 3× this. |

```dotenv
# .env.local (optional — the values above are the defaults)
NEXT_PUBLIC_AI_API_URL=https://api.openai.com/v1/chat/completions
NEXT_PUBLIC_AI_MODEL=gpt-4o-mini
NEXT_PUBLIC_AI_TIMEOUT_MS=30000
```

For [OrcaRouter](https://www.orcarouter.ai/switch/openrouter), set
`NEXT_PUBLIC_AI_MODEL=orcarouter` and leave `NEXT_PUBLIC_AI_API_URL` unset. The app sends
`orcarouter/auto` to `https://api.orcarouter.ai/v1/chat/completions`. Other
`orcarouter/…` model IDs also select that endpoint by default. To use a model ID such
as `openai/gpt-4o-mini` through OrcaRouter, set the OrcaRouter URL explicitly. Save an
OrcaRouter key in **Settings → AI assistance**.
Choose `orcarouter/free` for the free route. That route has its own rate limits and
[workspace eligibility requirements](https://www.orcarouter.ai/offers).

Requirements for a compatible endpoint:

- `POST /v1/chat/completions` accepting `model`, `messages`, `temperature`, and
  `response_format: { "type": "json_object" }`.
- Streaming (`stream: true`) is preferred. Relays that ignore streaming still work through
  a non-streamed fallback.
- Browser **CORS** must allow requests from the app origin (OpenAI and most relays do;
  self-hosted gateways may need CORS enabled).
- The model must reliably return a single JSON object.

Both review and plan use exactly the same URL and model. Plan generation is a single JSON
completion of up to 40 tasks, so model throughput is the main lever on speed.

### Where the settings live

| Data | Storage | Synced to Firestore? |
| --- | --- | --- |
| API key | `localStorage` key `structure-planner:ai:key` | **No** — never leaves the device |
| Enable switch | Zustand store (`aiEnabled`), persisted locally | **No** |
| Daily usage counter | `localStorage` key `structure-planner:ai:usage` | **No** |
| Saved reviews | Zustand `aiReviews` slice, persisted locally | **No** |
| Plan tasks | Normal `tasks` | **Yes**, like any other task |

Remove the key any time with **Settings → AI assistance → Remove**. Turning the switch off
does not delete the key.

---

## Privacy

- **Review** sends the note text plus linked-task context (title, expected/actual duration,
  and relevant times) to your provider.
- **Plan builder** sends the goal you type, today's date/weekday, and the task cap.
- The API key is sent only in the `Authorization` header to the configured endpoint.
- The key is never written to the Zustand store, the JSON export, or the Firestore mirror,
  and it is never logged by the app.
- Reviews you keep live in the local `aiReviews` slice. Generated tasks become ordinary
  tasks and sync with the rest of your plan.

---

## Usage limit

A single **daily cap of 20 AI requests** is shared by note review and plan generation
(`DAILY_REVIEW_CAP = 20` in `src/lib/ai/review-client.ts`).

- Re-opening an **unchanged saved review** is served from the local content-hash cache and
  costs nothing.
- Draft reviews (before a note is saved) are not cached — re-reviewing after an edit is a
  new request.
- Only a **successful** provider response increments the counter; failures and timeouts do
  not consume a slot.
- The cap resets by local calendar day.

---

## How plan generation works

1. The goal is trimmed and capped at **800 characters**.
2. The model receives today's date, weekday, the 40-task cap, and strict rules: dates must
   be `YYYY-MM-DD` and not before today; durations are integers **5–240** minutes; titles
   are short; details state exactly what a session covers (e.g. "Read pages 1–20").
3. The response is parsed and validated (`validatePlanResponse`):
   - Tasks with a missing/invalid title, detail, date, duration, or start time are dropped.
   - Dates before today are dropped.
   - The list is sorted by date, then start time.
   - A response with **no usable tasks** triggers one stricter validation retry.
   - At most **40 tasks** are kept.
4. The preview is grouped by day. Unticked tasks are skipped; the rest are added in one
   batch write and become normal tasks.

The model is **not** asked to pick icons or colors. `styleForTask` derives them from
keywords (reading → book/blue, study → graduation/purple, fitness → dumbbell/green, and so
on) so a plan looks coherent and the response stays smaller.

### Validation limits

| Field | Limit |
| --- | --- |
| Goal | 800 chars |
| Plan title | 80 chars (falls back to "Your plan") |
| Plan summary | 280 chars |
| Task title | 120 chars |
| Task detail | 280 chars |
| Task category | 60 chars (optional) |
| Duration | integer 5–240 minutes |
| Start time | `HH:mm` or omitted |
| Tasks | ≤ 40, ≥ 1 usable |

---

## How note review works

Pipeline (`requestReview`): enablement → key present → online → daily cap → content-hash
cache → provider call → validation → persist.

- Cache key is the **SHA-256 of the note text**, compared against the saved review's
  `contentHash`. A match reopens instantly at no cost.
- Draft reviews live only in the review sheet's component state and disappear when it
  closes.
- Each suggestion is a card you can apply individually; nothing is written into the note
  automatically.

---

## Transport and retries

`provider.ts` (transport version 2) posts JSON to the configured endpoint and consumes the
response as an **SSE stream**, so the timeout measures silence rather than total duration:

- **Stall timeout**: no data for `NEXT_PUBLIC_AI_TIMEOUT_MS` aborts the attempt.
- **Overall cap**: 3× the stall timeout.
- **One silent retry** after a timeout; a validation failure gets one stricter retry.
- Relays that ignore `stream: true` still work: the code falls back to reading a single
  JSON body.
- Markdown code fences around the JSON are stripped before parsing.

Prompt versions: review `4`, plan `1`. They are recorded on each saved review and returned
with each plan, so cached results can be invalidated later if the prompts change.

---

## Error codes

`ReviewError.code` maps to the messages shown in the sheet:

| Code | Typical cause | What to do |
| --- | --- | --- |
| `config` | AI switch off or no key | Enable AI / add a key in Settings |
| `network` | Browser offline | Reconnect and retry; notes/tasks stay local |
| `auth` | 401/403 from provider | Check the key and that it is valid for this endpoint |
| `provider` | Daily cap reached, 429, or other HTTP/API error | Wait for the cap, or check provider status/quota |
| `validation` | Model returned non-JSON or unusable data, even after retry | Retry; if persistent, try a model that supports `json_object` |
| `timeout` | Provider went silent past the stall timeout (retried once) | Raise `NEXT_PUBLIC_AI_TIMEOUT_MS`, or use a faster model |

---

## Performance

If generation feels slow, the cause is almost always one of these:

1. **The model.** Free/shared relay models can be queued and much slower than a paid
   first-party model. Point `NEXT_PUBLIC_AI_MODEL` (and the URL) at a faster model and
   rebuild.
2. **Output size.** A four-week daily plan can be ~30 tasks with details. Fewer or shorter
   sessions mean fewer output tokens.
3. **Rendering.** The transport streams, but the preview is rendered only after the whole
   response is parsed and validated. While it runs, the loading card shows elapsed seconds.

---

## Code map

| File | Responsibility |
| --- | --- |
| `src/lib/ai/provider.ts` | Prompts, model/endpoint config, `callReviewModel`, `callPlanModel`, JSON validation, SSE transport and retries |
| `src/lib/ai/review-client.ts` | BYOK key custody, usage counter, cache lookup, review pipeline |
| `src/lib/ai/plan-client.ts` | Plan pipeline, goal payload, task → `TaskInput` mapping and styling |
| `src/components/ai-review-sheet.tsx` | Review UI (suggestion cards, apply/save) |
| `src/components/ai-plan-sheet.tsx` | Plan UI (goal input, preview, add flow) |
| `src/components/settings-view.tsx` | AI switch, key entry/replace/remove, disclosure, usage line |
| `src/store/use-app-store.ts` | `aiEnabled`, `aiPlanOpen`, `aiReviews`, `addTasks`, review mutations |

## Troubleshooting

- **`401`/`auth`** — the key does not match the endpoint. Keys are provider-specific; an
  OpenAI key will not authenticate against a relay unless the relay expects it.
- **Requests fail with CORS in the console** — the endpoint does not allow browser
  origins. Use a provider/relay that does, or proxy it behind your own CORS-enabled
  gateway.
- **`validation` after retry** — the model does not honor `response_format: json_object`
  or wraps JSON in prose. Choose a compatible model.
- **Frequent timeouts** — raise `NEXT_PUBLIC_AI_TIMEOUT_MS` and rebuild. The overall cap
  scales with it (3×).
- **Nothing happens after enabling** — the switch and key are per device. Confirm the key
  is saved on this browser (Settings shows a masked key), and that you are online.
