# PLANNER_RULES.md
# Product Philosophy & Development Rules

## 1. Core Product Philosophy

The planner should reduce the amount of thinking required to organise work, not create more work just to organise it.

The application exists to help users:
- Capture tasks quickly.
- Organise work with minimal effort.
- Know what to work on next.
- Track actual working time automatically.
- Understand their progress without manually maintaining records.

**The ultimate goal:**

Open the planner → Know what to do → Start → Work → Finish → Close the planner.

The user should spend more time doing work and less time managing tasks.

---

## 2. Fundamental Design Principles

All development must follow these principles.

### 2.1 Minimise User Decisions
- Avoid unnecessary questions and input fields.
- Use sensible defaults wherever possible.
- Make optional information optional.
- Do not require users to configure everything before starting.
- Delay decisions until they are actually needed.
- Prefer automatic behaviour over manual configuration.

### 2.2 Capture First, Organise Later
- Users must be able to create a task immediately.
- A task must not require a date, time, category or description.
- Newly created tasks without a schedule go into Inbox.
- Never block task creation because optional information is missing.

### 2.3 One Primary Action Per Screen
Every screen must have one obvious primary action.

| Screen | Primary action |
|---|---|
| Today | Start next task |
| Inbox | Add task |
| Week | Schedule tasks |
| Active task | Pause or complete |
| Insights | Review progress |

Avoid competing buttons and unnecessary navigation.

### 2.4 Automation Over Manual Input
- Automatically track working time.
- Automatically calculate task duration.
- Automatically update daily progress.
- Automatically save work sessions.
- Suggest what to work on next.
- Reduce repetitive data entry.

### 2.5 Keep the Interface Simple
- Avoid unnecessary settings.
- Hide advanced options until needed.
- Avoid excessive categories and task statuses.
- Do not introduce features that make the main workflow more complicated.
- Prioritise clarity over visual decoration.

---

## 3. Main Application Workflow

The application must be built around this workflow:

**ADD → INBOX → SCHEDULE → START → LOG → COMPLETE**

### Step 1: Add

Task creation must be fast.

Required:
- Task title only.

Optional:
- Scheduled date.
- Estimated duration.
- Description.
- Category.
- Repeat settings.

Rules:
- Save tasks immediately.
- Default destination is Inbox.
- Do not require a scheduling decision.
- Do not require a start time.
- Do not force users through multiple screens.

Target: Create a task in under 5 seconds.

### Step 2: Inbox

Inbox is the central place for unscheduled tasks and ideas.

Rules:
- All tasks without a scheduled date belong here.
- Users can schedule tasks later.
- Users can edit, archive or delete tasks.
- Do not automatically schedule Inbox tasks.
- Keep task capture separate from task planning.

### Step 3: Schedule

Scheduling should be simple.

Default scheduling options:
- Today.
- Tomorrow.
- Pick a date.
- Leave in Inbox.

Rules:
- A scheduled date does not require a specific start time.
- Start time is optional.
- Estimated duration is optional.
- Recurring schedules belong in advanced options.
- Users should be able to move tasks using simple interactions.

Never require scheduling when creating a task.

### Step 4: Start

Starting a task must require one action.

When the user presses Start:
- Start the timer automatically.
- Record the actual start timestamp.
- Set the task status to `in_progress`.
- Display the active task and elapsed time.
- Ensure only one timer is active at a time.

Do not require confirmation screens before starting.

### Step 5: Log

Time tracking must happen automatically.

Supported actions:

| Action | Behaviour |
|---|---|
| Start | Begin a work session |
| Pause | Stop the timer and save elapsed time |
| Resume | Begin another work session |
| Done | Complete the task and save time |
| Continue later | Save time but keep task unfinished |

Rules:
- Store actual timestamps.
- Preserve time logs across browser refreshes.
- Support multiple sessions per task.
- Calculate total tracked time from saved sessions.
- Do not require manual time entry.
- Allow completion without a time log.

### Step 6: Complete

When a task is completed:
- Set its status to `done`.
- Save its completion timestamp.
- Stop the active timer if applicable.
- Update daily progress.
- Remove it from the active task list.
- Preserve its historical time logs.

Completed tasks must remain available in history and Insights.

---

## 4. Today Dashboard

Today is the heart of the application.

It must immediately answer four questions:

1. What should I work on next?
2. How do I start working?
3. How much have I accomplished today?
4. What tasks are still remaining?

### Required Sections

#### A. Today's Progress
Display:
- Actual time tracked.
- Number of completed tasks.
- Remaining tasks.
- Progress towards the daily goal, if configured.

Do not confuse estimated duration with actual tracked time.

#### B. What's Next?

Show one recommended task.

Display:
- Task title.
- Estimated duration, if available.
- Relevant category, if available.
- Start button.

The recommendation must be optional. Users must remain in control.

#### C. Remaining Tasks

Display all tasks scheduled for today that are not completed.

Allow users to:
- Start a task.
- Change its schedule.
- Mark it complete.
- Move it to Inbox.

#### D. Completed Tasks

Show completed tasks in a collapsed section by default.

Allow users to review their completed work.

### Adaptive Dashboard Behaviour

The Today screen should adapt to the current situation.

| Situation | Dashboard behaviour |
|---|---|
| Nothing started | Recommend the next task |
| Task running | Prioritise active timer |
| Task completed | Update progress and suggest next task |
| No scheduled tasks | Show Inbox suggestions and Add action |
| All tasks completed | Show daily achievement summary |

Avoid unnecessary distractions while a timer is running.

---

## 5. Smart Task Suggestions

The planner should help users decide what to do next.

Suggestions should consider:
- Tasks scheduled for today.
- Unfinished tasks.
- Available time.
- Estimated task duration.
- Task priority, if configured.
- Previously postponed tasks.

Rules:
- Prefer tasks that fit the available time.
- Prioritise scheduled tasks over unrelated Inbox tasks.
- Do not force users to follow suggestions.
- Do not automatically change task schedules without permission.
- Do not require AI for basic task recommendations.

Start with deterministic rules before introducing AI.

---

## 6. Unfinished Task Management

Unfinished tasks must not create unnecessary administrative work.

Rules:

| Situation | Expected behaviour |
|---|---|
| Task unfinished | Keep it open |
| New day begins | Offer to reschedule |
| Task scheduled for today | Keep visible |
| Task postponed repeatedly | Suggest reviewing it |
| Task completed | Remove from active list |
| Task no longer needed | Allow archiving |

Never automatically move every unfinished task forward indefinitely.

Provide a simple daily review:
- Keep for today.
- Move to another date.
- Return to Inbox.

The planner must not make users feel guilty about unfinished tasks.

---

## 7. Time Tracking Rules

Time tracking must be reliable.

Technical requirements:
- Store start and end timestamps for each work session.
- Calculate elapsed time using timestamps, not just an in-memory counter.
- Support multiple sessions per task.
- Persist timer state.
- Recover active sessions after browser refresh.
- Prevent overlapping active timers.
- Handle browser closure and interrupted sessions safely.
- Distinguish estimated time from actual time.

A task can have zero tracked time and still be completed.

---

## 8. Application Navigation

Keep the main navigation minimal.

Recommended primary navigation:

1. Today — execute work.
2. Inbox — capture tasks.
3. Week — organise schedules.
4. Insights — review progress.

A universal Add button should be accessible from every main screen.

Avoid creating additional navigation items unless they provide clear value.

---

## 9. Development Priorities

Implement features in this order.

### Phase 1: Essential Workflow
- Quick Add.
- Inbox.
- Basic scheduling.
- Today dashboard.
- Start, Pause, Resume and Done.
- Automatic time tracking.

### Phase 2: Better Organisation
- Week view.
- Task rescheduling.
- Unfinished task management.
- Recurring tasks.
- Task categories and priorities.

### Phase 3: Intelligence
- Smart task suggestions.
- Available-time awareness.
- Natural language task creation.
- Intelligent daily planning.
- AI productivity insights.

Do not build advanced AI features before the basic workflow is reliable.

---

## 10. Product Quality Measurements

These are target measurements for evaluating the application.

| Measurement | Target |
|---|---|
| Create a task | Under 5 seconds |
| Start a task | One click |
| Complete a task | One click |
| Required fields for task creation | One |
| Manual time entry | Not required |
| Active timers | Maximum one |
| Daily planning overhead | Under 2 minutes |

Measure actual user effort, not just the number of available features.

---

## 11. Mandatory Rules for AI Coding Agents

Any AI coding agent working on this project must follow these rules.

Before implementing a feature:

1. Understand the existing workflow.
2. Identify the problem the feature solves.
3. Consider whether the feature can be implemented with fewer interactions.
4. Check whether an existing feature already solves the problem.
5. Avoid introducing unnecessary configuration or complexity.

During implementation:

- Preserve existing functionality unless explicitly requested otherwise.
- Follow the established architecture and coding conventions.
- Keep business logic separate from UI components.
- Reuse existing components where appropriate.
- Avoid unnecessary dependencies.
- Keep the implementation maintainable.
- Handle errors and interrupted operations.
- Do not introduce features outside the agreed scope.

After implementation:

- Test the complete user workflow.
- Check desktop and mobile usability.
- Verify timer accuracy.
- Verify task status transitions.
- Check that refreshing the browser does not lose progress.
- Confirm that optional fields remain optional.

### Mandatory Design Review

Before completing any significant feature, review it from two perspectives:

**Product Designer**
- Is the workflow intuitive?
- Can we remove steps?
- Can we provide better defaults?
- Is the primary action obvious?

**Critical Reviewer**
- Does this introduce unnecessary complexity?
- Does it create more work for the user?
- Are there edge cases?
- Can the same outcome be achieved more simply?

If a simpler solution exists, prefer it.

Do not claim that an independent agent reviewed a feature unless an actual independent review was performed.

---

## 12. The Golden Rule

Every feature must pass this question:

**Does this help users spend less time organising and more time doing?**

If the answer is no, reconsider the feature.

The planner should never become another task that users have to manage.

**Open → Decide → Start → Work → Done.**

That is the experience we are building.