# Date-scope review

Reviewed the task, note, session, calendar, and achievement display paths on 10 December 2026.
The scope rules are implemented in `src/lib/date-scope.ts` and exercised with records
from today, yesterday, older weeks, future dates, and legacy undated tasks.

| Area | Finding and resulting behavior |
| --- | --- |
| Add note task picker | Previously used all unarchived tasks despite its day heading. Now includes only tasks planned for or actually worked on the chosen day. |
| Note backfill/context | The note's filed day and linked task's day are kept separately and saved correctly. Moving the filed day clears a link from a different day; task actions carry their selected day into the note form. |
| Manual time task picker | Previously listed the entire task collection and retained selections across date changes. Now filters by the entry date and clears the selection when that date changes. An explicitly opened task remains available on the initial entry date without loading its surrounding history. Empty days show an empty state rather than a blank modal. |
| Task-detail notes | Previously showed the last five notes across all dates. Now shows notes filed on the task-detail day. |
| Task-detail sessions | Previously showed the latest sessions from all time. Now shows sessions within the selected Monday–Sunday week, labeled accordingly. |
| Daily task lists and timeline | Legacy undated tasks previously appeared every day. They now belong to their capture day or an actual logged-work day; old unfinished undated work remains under For later. Old logs prevent imported tasks from being mistaken for newly created work. |
| Weekly unfinished review | Previously included every earlier dated task. Now bounded to earlier dates within the selected week. |
| Week strip and calendar | Planned dots no longer include every historical task. Week-strip logs are scoped to its selected week; month-calendar logs to the visible calendar grid. Day details use the shared day selector. |
| Duplicate-title hint | Old tasks no longer trigger duplicate warnings for unrelated days. Matching is limited to the chosen day or the explicit For later queue. |
| Note AI context | Uses the linked note's day; a missing day defaults to today rather than falling back to the task's entire history. |
| Achievements | The existing day/week date boundaries were correct. Filters now share the common scope rules, start from the planner's selected week, and show three recent achievements, a total, and a selectable day strip. The complete selected-period list requires See all. Full history requires View all history. |

## Intentional broader views

- For later is an explicit unscheduled-work queue, not today's task list. Completed items are excluded.
- Challenges retain their explicitly labeled 30-day window.
- Archived tasks, exports, persistence, timer recovery, and cloud sync still operate on their
  complete data sets. Display filters must not erase historical records or truncate backups.
- Full achievement history is available only through an explicit action.

## Related UI changes

Weekly has Tasks, Timeline, and Challenges views. Timeline shows 04:00–24:00, follows the
chosen day, and keeps drag previews and saved starts within the visible time range. Earlier
tasks remain available in Tasks. Importance is chosen by the user through a star icon;
task names do not determine importance automatically.

## Verification

`tests/date-scope.test.mjs` covers day membership, logged work, old undated records,
restored creation dates, local time bucketing, week/year boundaries, and note/session ranges.
The browser regression checks exercise real note linking/backfill, manual entry date changes,
empty days, task-detail scopes, Timeline day switching/dragging, a 17-task achievement week,
and explicit all-history access. Browser test data uses an isolated temporary profile.

The review addresses the identified display paths. It does not constitute a live Firebase
or AI-provider integration test, or a usability study with children.
