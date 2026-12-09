# My Tracker tab: design

Date: 2026-12-09 · Status: draft for approval

## Intent

A personal logbook inside The Docket for things that are not Jira work: training hours, time off, and any other item the user chooses to track. The point is review readiness: at any time the user can see whether each tracked item is on track against its requirement, and can carry that evidence into 1:1 / PWB reports and Chat.

The same tab also becomes the home of the personal To-Do list, which stays fully usable on the Task Management page.

## Goals

- Log entries (date, category, amount, note) quickly.
- Let the user define their own categories, each with an optional goal.
- Show progress and pace per category ("on track", "behind pace", "over limit").
- Show a one-line tracker summary in the Task Management header.
- Move To-Dos onto My Tracker while keeping the full To-Do list on Task Management, with a per-to-do "show on Task Management" checkbox.
- "Add to chat" and Excel export for tracker data.
- Optional inclusion of tracker data in My Metrics 1:1 Prep and PWB Review reports.

## Non-goals

- No Jira sync, no team or shared visibility (no Postgres team DB).
- No approval workflow, timesheets or payroll semantics.
- No recurring/automatic entries.

## Anti-goals (would make it a failure even if it works)

- Tracker data that changes or vanishes when the user switches Jira site.
- Personal hours (especially time off) sent to the AI provider without the user ticking a box for it.
- To-Dos becoming harder to add or prioritize from Task Management than today.

## Constraints

- Stack: React 18 + Vite + Electron, Express, better-sqlite3. Semantic UI React where pages already use it, custom CSS, custom SVG for any chart (no chart libraries).
- Additive schema changes only (`CREATE TABLE IF NOT EXISTS` / `ensureColumn`), tested on a copy of the database first.
- Public repo: committed text stays free of organization-specific details.
- Docs to update after implementation: DEVELOPER_GUIDE.md, END_USER_GUIDE.md, README.md (and JIRA_SETUP.md only if it references the nav).

## Approaches considered

1. **Store in the personal database next to To-Dos (`data/personal-todos.sqlite`)**: chosen. That file is independent of the active Jira site, already backs To-Dos, and keeps all personal data in one place.
2. Store in each Jira site's database (like PM Asks): rejected, because data would appear to disappear on site switch.
3. Browser localStorage only: rejected, because it is fragile and the server could not read it for reports.

## Decided design

### Navigation

- New nav link **"My Tracker"** at `/my-tracker`, placed after "Task Management".
- Page sections (collapsible, same pattern as other pages): **Tracking** first, **To-Dos** second.

### Data model (in `personal-todos.sqlite`, created in `openTodoDatabase`)

`tracker_categories`
- `id` INTEGER PK
- `name` TEXT NOT NULL (unique, case-insensitive)
- `unit` TEXT NOT NULL DEFAULT 'hours' (free text; e.g. "hours", "sessions")
- `goal_type` TEXT NOT NULL DEFAULT 'none' CHECK IN ('none', 'minimum', 'limit')
- `goal_amount` REAL (null when goal_type = 'none')
- `period_start` TEXT, `period_end` TEXT (ISO dates; null when no goal)
- `archived` INTEGER NOT NULL DEFAULT 0
- `sort_order` INTEGER NOT NULL DEFAULT 0
- `created_at`, `updated_at`

`tracker_entries`
- `id` INTEGER PK
- `category_id` INTEGER NOT NULL REFERENCES tracker_categories(id)
- `entry_date` TEXT NOT NULL (ISO date)
- `amount` REAL NOT NULL (> 0)
- `note` TEXT NOT NULL DEFAULT ''
- `created_at`, `updated_at`

`todos`: add `show_on_task_management INTEGER NOT NULL DEFAULT 1` via `ensureColumn`. Existing rows get 1, so nothing disappears.

Seed on first creation: two categories, "Training" (minimum, no amount yet) and "Time off" (limit, no amount yet). A goal type without an amount behaves like "none" until the user sets one.

### Goals and pace

- Progress = sum of entries whose `entry_date` falls within [period_start, period_end].
- Expected-by-today = goal_amount × (days elapsed ÷ days in period), clamped to the period.
- Minimum goals: "Met" if progress ≥ goal; "On track" if progress ≥ expected; otherwise "Behind pace" with the shortfall.
- Limit goals: "Over limit" if progress > goal; "Ahead of pace" (using it faster than an even rate) if progress > expected; otherwise "Within allowance" with the remaining amount.
- No goal: total for all time and for the current year.
- After `period_end`, the card shows the final result ("Met", "Missed by N", "Within allowance", "Over limit") and prompts the user to set the next period. Old entries are kept.

### Tracking section UI

- One card per non-archived category: name, progress bar (custom SVG/CSS), "12 of 40 hours · Behind pace by 3", period dates.
- Quick-add row at top: date (defaults to today), category dropdown, amount, note, Add.
- Entry log under each card (newest first), with inline edit and delete.
- "+ Track something new" button at the top of the Tracking section, always visible, opens an inline form:
  - Name (required, e.g. "Certification study", "Mentoring", "Conference talks")
  - Unit (defaults to "hours"; free text such as "sessions" or "books")
  - Goal: None / Reach at least / Stay under, then amount and period start and end (shown only when a goal is chosen)
  - Save creates the category and a new card appears right away, ready for entries.
- Each card has an Edit action with the same form (rename, change unit, goal or period) and Archive. An "Archived" toggle shows archived categories so they can be restored.
- The quick-add category dropdown ends with "+ New category…", which opens the same form so a new item can be created while logging.
- "Add to chat" and "Export to Excel" buttons (see below).

### To-Dos

- One shared list, same API as today. Task Management keeps its full To-Do UI (quick add, priority, due date, done, clear completed) and lists only to-dos with `show_on_task_management = 1`.
- My Tracker lists every to-do with a "Show on Task Management" checkbox per row and a select all / clear all control at the top.
- New to-dos default to shown (a to-do added from Task Management must stay visible there).
- Shared state through the existing `TodosContext`, so changes on one page show on the other.

### Task Management one-liner

- In the Task Management header: one line summarizing tracked categories with goals, e.g. `Training 12 of 40 h, behind pace · Time off 56 of 120 h`, linking to `/my-tracker`. Hidden when no category has a goal.

### Add to chat

- Saves a chat session artifact (`saveChatSessionArtifact`, type `personal_tracker`) containing, per category: name, unit, goal, period, progress, pace status, and the entries in the current goal period (or the last 90 days when there is no goal).

### Excel export

- "Export to Excel" on the Tracking section opens a small dialog: date range (defaults to the current calendar year), categories (all ticked by default, archived ones included only if ticked), Download.
- Built server-side with exceljs (already a dependency, same approach as `taskWorkbook.mjs`) and returned as an `.xlsx` download named `my-tracker-<from>-to-<to>.xlsx`.
- Sheet "Summary": one row per category with name, unit, goal type, goal amount, goal period, total in the chosen range, progress in the goal period, and status.
- Sheet "Entries": date, category, amount, unit, note, sorted by date. Dates as real Excel dates, amounts as numbers, header row frozen and filterable.

### My Metrics reports

- 1:1 Prep and PWB Review get an **"Include My Tracker"** checkbox, off by default, persisted like the other report options.
- When ticked, the client sends `includeTracker: true`; the server reads the tracker tables and adds a "Personal tracking" section to the prompt in `aiInstructions.mjs`, next to the goals section.
- Window: PWB uses its selected period ending today (quarterly = last 3 months, mid-year = 6, yearly = 12); 1:1 Prep uses the last 14 days plus each goal's period-to-date status.

### API (registered alongside the to-do routes, using the personal database)

- `GET/POST /api/tracker/categories`, `PUT/DELETE /api/tracker/categories/:id` (delete only when no entries; otherwise archive)
- `GET /api/tracker/entries?from&to&categoryId`, `POST /api/tracker/entries`, `PUT/DELETE /api/tracker/entries/:id`
- `GET /api/tracker/summary` (progress and pace per category, used by the one-liner, chat and reports)
- `POST /api/tracker/export` with `{ from, to, categoryIds }` returns the `.xlsx` file
- `PUT /api/todos/:id` accepts `showOnTaskManagement`. Select all / clear all sends one update per to-do through the existing save queue, so a pending edit can never overwrite the new visibility (a separate bulk endpoint was dropped in review for that reason).

## Builder's calls (decided during write-up; user may override)

- Units are free text per category, default "hours".
- Seeded categories "Training" and "Time off".
- Pace formula is linear across the period.
- 1:1 report window of 14 days.
- Categories with entries are archived, not deleted.
- A finished period is not rolled over automatically; the user sets the next one.

## Left to the builder

- Component file layout, CSS naming, and tests (node:test, matching existing style).
- Exact wording of status labels and empty states.
