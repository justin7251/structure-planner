# Structure Planner: plan the work, see the achievement

Product direction, updated 10 December 2026. The three-screen layout, quick and thoughtful
planning, task breakdowns, execution progress, and achievement review are
now implemented. See README.md for the current workflow and verification commands.

## Purpose

Be ambitious about what the planner helps people achieve, while keeping the interface simple.
Help users turn available time into focused execution and visible results.

**Available time → Priorities → Time blocks → Output goals → Execute → Review achievements.**

## Three screens

| Screen | Purpose |
| --- | --- |
| Weekly | Opens on Today. Add a task, see what to do next, press Start, and see what you finished. For later tasks stay here. |
| Achievements | See what you finished, which outputs you produced, and how planned time compared with actual time. |
| Settings | Account, reminders, appearance, AI setup, and data controls. |

Weekly opens with Today as the screen heading. Choose a day reveals the week and calendar.
There is no separate Inbox or Today tab. The core flow is Add task → Start → Done.

The following rules take precedence over older terminology in this plan: use Make smaller
steps and What do you want to finish?; display Important rather than MIT/LIT; keep time
budgets and other planning controls optional and collapsed. Quick tasks default to today
or the chosen day. No example content is shown in the UI. Real child usability testing
is still needed to establish whether the workflow can be understood without teaching.

## Plan around the time you actually have

Current UI decision: remove the daily availability input and planned/remaining counters
from Weekly. Time estimates remain on tasks and steps. This supersedes the daily-budget
panel proposed below; existing saved preferences are retained for compatibility.

Start a day's planning with: **“How much time do you have today or tomorrow?”**

Let the user enter a time budget, such as two hours, and optionally specify free windows,
such as 18:00–20:00. A budget alone is enough to start; exact times can come later.
Show available, planned, and remaining time together. Warn gently when the plan exceeds
the budget and let the user adjust it. Never silently move work or stretch the day.

## Choose what matters

- **MITs — Most Important Tasks:** the outcomes that matter most for the day. Encourage
  a small, realistic selection and reserve time for them first.
- **LITs — Least Important Tasks:** lower-priority work to fit around MITs, such as email
  or piano practice when those are lower priorities for that user.

Priority is the user's choice; an activity is not inherently an MIT or LIT. Capturing a
task still requires only a title. Prioritizing and breaking it down happen during planning.

## Two ways to plan

Use one Add task overlay with a quick path and an optional **Break it down** action.
Do not make the user choose a planning mode before entering their idea.

| Path | Best for | Experience |
| --- | --- | --- |
| Quick and easy | A clear, small action: "10 push-ups" or "Reply to Sam's email" | Enter it, optionally choose a day/time, and save or start. The task already says what done means. No extra outcome questions or breakdown required. |
| Thoughtful planning | A broad goal: "Learn science" or "Prepare a presentation" | Help the user narrow the goal, define an expected outcome, break it into steps, and fit those steps into available time. |

Quick tasks can become thoughtful plans later through **Break it down**. Both paths
produce tasks in the same Weekly planner and use the same completion and timer controls.
Neither path requires timing a task to complete it.

### Thoughtful planning example: learn science

"Learn science" is a starting idea. Help the user turn it into work they can begin:

1. **Choose the topic:** "Which part of science?" For example, photosynthesis.
2. **Choose the material:** "What will you use?" For example, a named textbook, pages 42–47.
3. **Define the outcome:** "After 30 minutes, what should you understand or be able to do?"
   For example, explain photosynthesis in your own words and label a simple diagram.
4. **Make a small plan:** read pages 42–47 for 10 minutes; write an explanation for
   10 minutes; draw and label the diagram for 5 minutes; check it and note questions
   for 5 minutes.
5. **Execute one step at a time**, then record what was understood or completed and
   what still needs work.

These details come from the user or an editable AI suggestion. Ask only what is missing,
one useful question at a time. Keep the plan adjustable rather than presenting a long form.

## Turn a larger task into an execution plan

1. **Block the time.** Give the task a duration and, when useful, a start time.
2. **Define the expected outcome.** Ask: "After these 30 minutes, what do you expect to
   have finished?" Help the user name the exact work and its finish line.
3. **Break it into steps.** Turn a large task into small, concrete actions the user can start easily.
4. **Execute.** Start the block, see the current step, and mark progress as work happens.

### Make the time block specific

Time alone is not the goal. In thoughtful planning, help the user think through
**what they will do, how much, and what finished looks like**. Keep this as a short prompt
inside the task overlay, using the existing title and details when they already answer it.

| Vague task | Planning prompts | Specific expected outcome |
| --- | --- | --- |
| Read a book for 30 minutes | Which book? Which chapter or pages? | Read pages 20–35 of the chosen book |
| Exercise for 30 minutes | Which exercises? How many sets or repetitions? | Complete the chosen push-up and sit-up sets, with the user's own targets |
| Research for 30 minutes | What question are you researching? What will you collect? | Save three sources that answer the chosen question |
| Email for 15 minutes | Which messages need a reply? | Reply to the three selected messages |

These are planning examples, not prescribed reading speeds or exercise routines. Let the
user choose a realistic amount and revise it as they learn. An outcome can be practice
or understanding, as well as something produced; it needs a finish line the user recognizes.

- Ask only for missing specifics. Do not ask which book or pages again when already provided.
- Keep capture title-only. During planning, show an editable **By the end, I will…** line;
  let the user start with their best expectation rather than forcing a long questionnaire.
- Show the expected outcome beside the current step during execution.
- When the block ends, ask **What did you finish?** Compare the result with the expectation:
  achieved, partly achieved, or changed direction. Allow a brief actual result, such as
  "Read pages 20–28", and keep the remaining work available to plan later.
- Finishing the timer does not mean finishing the task. Insights shows actual achievements
  alongside expectations, helping the user make better plans without a penalty score.

Example MIT: **Create a measurable skills practice plan.**

Output goal: a saved plan naming the skills, practice activities, and a way to measure progress.

| Step | Time | Completion check |
| --- | --- | --- |
| Research approaches | 10 min | Save three useful findings |
| Work on the skills plan | 15 min | Draft the skills and practice activities |
| ↳ Decide which skills | 5 min within the 15 min | Name the skills to practise |
| ↳ Choose practice activities | Remaining 10 min | Give each skill an activity |
| Decide how to measure progress | 40 min | Define a baseline and a success measure |

Total block: **65 minutes**. Parent steps include their children's time; do not count it
twice. If the user instead puts a 40-minute step inside a 15-minute parent, flag the
mismatch and offer to enlarge the parent or shorten the step.

### Make the next action easy

Give every task a **Break into steps** action in its overlay. Users can write a simple
checklist themselves or ask AI for an editable suggestion. Keep title-only capture fast;
breaking down a task is available whenever it helps, without becoming a required form.

- Name each step with an action and a clear stopping point: "Find three sources" rather
  than "Research". Aim for roughly 5–15 minutes where practical, without enforcing a limit.
- If a step still feels too large, let the user split it again. Present an ordered checklist
  with expandable substeps, rather than a separate project-management screen.
- Keep one clear output goal for the whole task. Step titles can explain completion;
  separate descriptions and estimates are optional.
- Let users edit, reorder, add, or remove suggested steps before applying them.
- During work, emphasize **Do this now** and show the next step quietly below it. Completing
  a step reveals the next action; the user can also choose a different step.
- Show progress such as **2 of 5 steps complete**. Preserve completed steps when work is
  paused or continued tomorrow, so partial achievement remains visible.
- Completing the last step offers **Finish task** and a chance to record the result.
  The user confirms that the overall output goal is achieved.

For example, replace "Write a report" with: choose the main point, find three sources,
write five outline bullets, draft the first section, and review the draft. Each step
should make it easier to begin and recognize progress.

Keep the full checklist collapsed in Weekly until opened. During execution, highlight the current
step and its output. Use one active task timer; changing steps must not create overlapping
sessions. Reaching the time limit prompts a decision to finish, continue, or replan; it
does not automatically mark an output achieved.

## Make achievement visible

Weekly shows completed work on its day, alongside the remaining plan. Lead the daily
summary with **outputs achieved and MITs completed**, followed by time spent.

Insights answers: What did I achieve? Which important work moved forward? Were my time
estimates realistic? Keep charts secondary to the actual finished work and outputs.

Allow a short result note or a link to the output. Completion without a timer remains
valid. Partial progress stays visible when a block ends before the goal is finished.
Use neutral language for unfinished work; avoid guilt-based ratings and scores.

## Keep the UI calm

- Use consistent headers, spacing, task rows, and buttons across the four screens.
- Keep **+**, **Add note**, and **AI** together in a predictable action area.
- Add task opens a compact overlay; details, priority, outputs, and steps expand when needed.
- Task details and notes follow the same overlay pattern, keeping the planner visible behind them.
- Keep the timer compact with Pause/Resume, Done, and Continue later. Controls never cover the plan.
- Phones show a selected day and a week selector; desktop can show the week together.
- AI can suggest priorities, breakdowns, and blocks within the available time. Show a draft
  for the user to edit and apply. Manual planning must work equally well.

## Build in three steps

1. **Clear foundation:** establish the four screens, consistent layout, shared overlays,
   compact timer, and stable action placement. Preserve existing tasks, notes, and logs.
2. **Focused planning and execution:** preserve quick entry for clear, small actions;
   add thoughtful planning with daily time budgets, MIT/LIT selection, output goals,
   easy task breakdowns, and time blocks. Show one manageable action at a time and
   preserve step progress across pauses, refreshes, and replanning.
3. **Visible achievement:** show completed outputs and MIT progress in Weekly and Insights.
   Add AI assistance to the same planning flow once manual planning works reliably.

Extend the saved task model only where needed for priorities, outputs, and step progress;
keep existing records compatible. Store daily availability separately from task estimates.
Existing notes, recurring tasks, and challenges remain reachable within the four-screen structure.

## Done means

A user can save or complete "10 push-ups" without extra planning questions, or turn
"Learn science" into a specific outcome and manageable steps. They can fit work into
available time, execute it, and clearly see what they achieved. Verify this on phone and desktop, including
over-budget plans, nested step totals, partial completion, timer pause/resume, and refresh
recovery. Saved tasks, notes, progress, and tracked time must remain intact.

This proposal replaces the earlier cleanup plan. Where older project rules prescribe a
separate Today screen, make completed work secondary, or use guilt-based ratings, this
direction supersedes those choices.
