# My Tracker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a "My Tracker" tab for personal tracked items (training, time off, custom categories) with goals and pace, Excel export, Add to chat, optional inclusion in 1:1 / PWB reports, and a shared To-Do list with per-item "show on Task Management".

**Architecture:** All tracker data lives in the site-independent personal database (`personal-todos.sqlite`, opened by `openTodoDatabase`). A pure server module computes progress and pace; Express routes expose CRUD, summary and export; the React page consumes them. The To-Do list UI is extracted into one component used on both pages.

**Tech Stack:** React 18, react-router-dom 7 (hash router), Semantic UI React, Express 5, better-sqlite3, exceljs, node:test.

**Spec:** `docs/superpowers/specs/2026-12-09-my-tracker-design.md`

## Global Constraints

- Branch `gmaxey_my_tracker` from `pilot`.
- Additive schema only: `CREATE TABLE IF NOT EXISTS` and add-column-if-missing; never drop or rewrite existing `todos` rows.
- Tracker data never goes to the AI provider unless "Include My Tracker" is ticked (off by default) or the user presses "Add to chat".
- No chart libraries; progress bars are CSS/SVG.
- Public repo: no organization-specific names in code, tests or docs.
- Dates are ISO `YYYY-MM-DD` strings computed in local time.

## Review Focus

1. Switching Jira site: tracker data and to-do visibility must be unchanged (routes use the personal DB, not the site DB, and are not wrapped in `withSiteOperation`). Test in Task 2.
2. Amounts like `1.5` and `0.25` must store and sum exactly enough to display to 2 decimals; `0`, negative, non-numeric are rejected with 400. Test in Task 2.
3. A goal type set without an amount or period behaves like "none" (no NaN, no division by zero; zero-length period). Test in Task 1.
4. Placeholder (unsaved) to-dos and rows from before the upgrade count as shown on Task Management. Test in Task 5 (`isShownOnTaskManagement`).
5. Today after `period_end` or before `period_start`: status is final result or "Not started", never a negative pace. Test in Task 1.

---

### Task 1: Tracker schema and pace logic

**Files:**
- Modify: `server/db/todoDatabase.mjs` (`openTodoDatabase`)
- Create: `server/lib/personalTracker.mjs`
- Test: `tests/personalTracker.test.mjs`

**Interfaces:**
- Produces:
  - Tables `tracker_categories`, `tracker_entries` exactly as in the spec; `todos.show_on_task_management INTEGER NOT NULL DEFAULT 1` (added with a `PRAGMA table_info` check). Seed "Training" (`minimum`) and "Time off" (`limit`), unit `hours`, only when `tracker_categories` is empty on first creation (record seeding in a `tracker_meta` key so deleting both does not reseed).
  - `computeCategoryStatus(category, { periodTotal, today }) -> { hasGoal, goalAmount, periodTotal, expected, status, delta, periodState }` where `status ∈ "none"|"met"|"on_track"|"behind"|"missed"|"within"|"ahead_of_pace"|"over_limit"|"not_started"`, `periodState ∈ "none"|"upcoming"|"active"|"ended"`.
  - Store functions taking `db`: `listCategories(db, { includeArchived })`, `createCategory(db, input)`, `updateCategory(db, id, patch)`, `deleteOrArchiveCategory(db, id) -> "deleted"|"archived"`, `listEntries(db, { from, to, categoryIds })`, `createEntry(db, input)`, `updateEntry(db, id, patch)`, `deleteEntry(db, id)`, `getTrackerSummary(db, { today }) -> [{ category, allTimeTotal, yearTotal, ...computeCategoryStatus }]`.
  - `validateCategoryInput(input, { partial })` / `validateEntryInput(input, { partial })` throw `Object.assign(new Error(msg), { status: 400 })`.

- [ ] **Step 1: Write failing tests** in `tests/personalTracker.test.mjs`:
  - `openTodoDatabase` on a temp dir creates both tables, seeds exactly `["Training","Time off"]`, and a second open does not reseed after both are deleted.
  - Existing `todos` row inserted before the column existed (create old-shape table first, then call `openTodoDatabase`) reads `show_on_task_management === 1`.
  - `computeCategoryStatus({ goal_type:"minimum", goal_amount:40, period_start:"2027-01-01", period_end:"2027-12-31" }, { periodTotal: 10, today:"2027-07-02" })` → `status "behind"`, `expected ≈ 20` (±0.2), `delta ≈ -10`.
  - Same with `periodTotal: 25` → `"on_track"`; `40` → `"met"`; today `"2028-01-05"`, total 30 → `"missed"`, `periodState "ended"`.
  - Limit 120, mid-year, total 70 → `"ahead_of_pace"`; total 50 → `"within"`; total 130 → `"over_limit"`.
  - `goal_type:"minimum"` with `goal_amount:null` → `hasGoal false`, `status "none"`. `period_start === period_end` → no NaN.
  - Today before `period_start` → `"not_started"`, `periodState "upcoming"`.
  - Duplicate category name differing only by case → throws status 400.
- [ ] **Step 2:** `npm test -- tests/personalTracker.test.mjs` → FAIL (module missing).
- [ ] **Step 3:** Implement. Pace: `expected = goal * clamp(daysElapsedInclusive / daysInPeriodInclusive, 0, 1)`. Day counts from UTC-midnight parses of ISO dates. Round totals to 2 decimals at the edge (`Math.round(x*100)/100`).
- [ ] **Step 4:** Tests pass; existing `tests/todoMigration.test.mjs` and `tests/todoRoutes.test.mjs` still pass.
- [ ] **Step 5:** Commit `feat(tracker): personal tracker schema and pace logic`.

### Task 2: Tracker API and to-do visibility

**Files:**
- Create: `server/routes/trackerRoutes.mjs`
- Modify: `server/routes/todoRoutes.mjs`, `server/jiraProxy.mjs` (register next to `registerTodoRoutes`, `getDb: () => todoDb`; add `getPersonalDb: () => todoDb` to `routeCtx`)
- Test: `tests/trackerRoutes.test.mjs`, extend `tests/todoRoutes.test.mjs`

**Interfaces:**
- Consumes: Task 1 store functions.
- Produces: `registerTrackerRoutes(app, { getDb })` with routes from the spec:
  `GET/POST /api/tracker/categories` (`?includeArchived=1`), `PUT/DELETE /api/tracker/categories/:id` (DELETE → `{ result: "deleted"|"archived" }`), `GET /api/tracker/entries?from&to&categoryId`, `POST /api/tracker/entries`, `PUT/DELETE /api/tracker/entries/:id`, `GET /api/tracker/summary`.
  JSON shapes use camelCase: category `{ id, name, unit, goalType, goalAmount, periodStart, periodEnd, archived, sortOrder }`, entry `{ id, categoryId, entryDate, amount, note }`.
  To-dos: `mapRow` adds `showOnTaskManagement: boolean`; `PUT /api/todos/:id` accepts it; new `PUT /api/todos/visibility` `{ ids: number[], show: boolean }` → `{ ok, updated }` (register before `/api/todos/:id`).

- [ ] **Step 1: Failing tests** (same `withServer` pattern as `todoRoutes.test.mjs`, registering with a `withSiteOperation` that would 409 to prove tracker routes ignore it):
  - Create category "Mentoring" unit "sessions" goal minimum 6 → 201; create entry amount 1.5 → 201; summary shows `periodTotal 1.5`.
  - POST entry with amount `0`, `-1`, `"abc"`, missing category, bad date → 400 each.
  - DELETE category with entries → `archived`; without → `deleted`; archived hidden from default GET.
  - `PUT /api/todos/visibility` `{ ids:[a,b], show:false }` → both rows `showOnTaskManagement false` in `GET /api/todos`; `PUT /api/todos/:id { showOnTaskManagement:true }` flips one back; new to-do defaults `true`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement; errors with `status` → that status + `{ error }`, others → 500 + log.
- [ ] **Step 4:** Run tracker + todo route tests → PASS. `node --check server/jiraProxy.mjs`.
- [ ] **Step 5:** Commit `feat(tracker): tracker API and to-do visibility`.

### Task 3: Excel export

**Files:**
- Create: `server/lib/trackerWorkbook.mjs`; Modify: `server/routes/trackerRoutes.mjs`
- Test: `tests/trackerWorkbook.test.mjs`

**Interfaces:**
- Produces: `buildTrackerWorkbook({ from, to, categories, entries, summary }) -> Promise<Buffer>`; `POST /api/tracker/export` `{ from, to, categoryIds }` → xlsx with `Content-Disposition: attachment; filename="my-tracker-<from>-to-<to>.xlsx"`.

- [ ] **Step 1: Failing test:** build from fixtures, load with `ExcelJS.Workbook().xlsx.load(buffer)`; assert sheets `["Summary","Entries"]`; Summary headers `["Category","Unit","Goal type","Goal","Goal period","Total in range","Goal-period progress","Status"]`; Entries headers `["Date","Category","Amount","Unit","Note"]`, row 2 date cell is a `Date`, amount a number, `views[0].state === "frozen"`, `autoFilter` set; entries sorted by date. Route test: invalid `from > to` → 400.
- [ ] **Step 2:** FAIL. **Step 3:** Implement (mirror `taskWorkbook.mjs` style). **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(tracker): Excel export`.

### Task 4: Reports and Add to chat

**Files:**
- Modify: `server/lib/personalTracker.mjs` (add formatter), `server/routes/reportRoutes.mjs`, `src/Pages/components/ProjectReportPanel.jsx`, `src/services/jiraClient.js` (`generateProjectReport` passes `includeTracker`)
- Create: `shared/trackerText.mjs`
- Test: `tests/trackerText.test.mjs`, extend `tests/aiInstructions.test.mjs` or a report route test if one covers career reports

**Interfaces:**
- Produces: `formatTrackerText(summary, entries, { title }) -> string` (markdown: one `###` per category with goal/period/progress/status line, then up to 50 dated entry bullets, "…and N more" after). Used by both server (report) and client (chat).
  `reportWindow(reportType, pwbPeriod, today) -> { from, to }`: one_on_one → 14 days; pwb quarterly/mid_year/yearly → 3/6/12 months back to today.
- [ ] **Step 1: Failing tests:** `formatTrackerText` output contains `Training`, `12 of 40 hours`, `Behind pace by 3`; entries over 50 truncated with "…and 2 more"; `reportWindow("pwb","quarterly","2027-07-15")` → `{ from:"2027-04-15", to:"2027-07-15" }`; one_on_one → `from "2027-07-01"`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. In `reportRoutes`, when `req.body.includeTracker === true` and the report is 1:1 or PWB, read via `getPersonalDb()` and push `"## Personal tracking"` + text into `contextLines`; ignore the flag for status reports. In `ProjectReportPanel`, add a Semantic `Checkbox` "Include My Tracker (training, time off and other tracked hours)" under the goals fields, `usePersistedState("project-report-include-tracker", false)` (not site-scoped), shown only for career reports.
- [ ] **Step 4:** PASS; `npx vite build` succeeds.
- [ ] **Step 5:** Commit `feat(tracker): include tracker in 1:1 and PWB reports`.

### Task 5: My Tracker page, shared To-Do list, one-liner

**Files:**
- Create: `src/services/trackerClient.js`, `src/Pages/MyTracker.jsx`, `src/Pages/myTracker.css`, `src/Pages/components/TodoList.jsx`, `src/Pages/components/tracker/CategoryForm.jsx`, `src/Pages/components/tracker/CategoryCard.jsx`, `src/Pages/components/tracker/ExportDialog.jsx`, `src/utils/trackerView.js`
- Modify: `src/AppRouter.jsx` (lazy route `/my-tracker`, nav item "My Tracker" after "Task Management"), `src/context/TodosContext.jsx` (pass `showOnTaskManagement` through save queue; add `handleShowChange(index, show)` and `handleShowAll(show)` calling `/api/todos/visibility`), `src/Pages/components/TaskManagerHeaderPanel.jsx` (replace inline list with `<TodoList filter="taskManagement" />`, add one-liner), `src/Pages/WorkWeekTasks.jsx` (drop the to-do prop plumbing now owned by `TodoList`)
- Test: `tests/trackerView.test.mjs`

**Interfaces:**
- Consumes: Task 2 JSON shapes; `formatTrackerText` from Task 4; `saveChatSessionArtifact({ type: "personal_tracker", label: "My Tracker", content })`.
- Produces (`src/utils/trackerView.js`, pure): `isShownOnTaskManagement(todo) -> boolean` (true unless `showOnTaskManagement === false`), `statusLabel(summaryRow) -> string` (e.g. "Behind pace by 3", "On track", "Met", "Over limit by 10", "Within allowance, 64 left", "Missed by 10", "Not started"), `oneLiner(summary) -> string` (`"Training 12 of 40 h, behind pace · Time off 56 of 120 h"`, goal categories only, `""` when none; unit "hours" abbreviated "h").

- [ ] **Step 1: Failing tests** for the three helpers, including placeholder todo `{ id: null }` → shown, `{ showOnTaskManagement:false }` → hidden.
- [ ] **Step 2:** FAIL. **Step 3:** Implement helpers, then UI per spec sections "Tracking section UI", "To-Dos", "Task Management one-liner", "Add to chat", "Excel export". Visibility checkbox column and select all / clear all appear only in `TodoList` when `filter="all"` (My Tracker); disabled for unsaved rows. Download the export blob via an object URL `<a download>` like the task export modal.
- [ ] **Step 4:** Helper tests PASS; `npx vite build` succeeds; manual check in `npm run desktop:dev`: add a category, log 1.5 h, see the card and one-liner update, untick a to-do and confirm it leaves Task Management, export opens in Excel, Add to chat shows on the Chat page, switch Jira site and data is unchanged.
- [ ] **Step 5:** Commit `feat(tracker): My Tracker page and shared to-do list`.

### Task 6: Docs and full verification

**Files:** `docs/DEVELOPER_GUIDE.md`, `docs/END_USER_GUIDE.md`, `README.md` (and `docs/JIRA_SETUP.md` only if it lists the nav tabs), `docs/user/task-management.md` if it describes the to-do list.

- [ ] **Step 1:** Document the tab, categories and goals, pace meaning, export, Add to chat, the report checkbox and that tracker data is local-only and sent to the AI provider only when chosen.
- [ ] **Step 2:** `npm test` (whole suite) and `npx vite build` → all pass.
- [ ] **Step 3:** Commit `docs: My Tracker`.
