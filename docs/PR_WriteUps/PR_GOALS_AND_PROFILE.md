# PR: Goals with success criteria and About me, shared with 1:1 Prep and PWB Review

## Summary
Adds a **My goals** section to My Tracker with a guided editor for an optional **About you** profile and goals with success criteria, periods and links. The 1:1 Prep and PWB Review reports now pick from the same saved goals and write about progress goal by goal. First step of the review-evidence features (quick log, week in review, end of day and others follow).

## Problem
| Symptom | Root cause |
|---------|------------|
| Report goals were one free-text box saved per Jira site, so the AI could not tell goals from criteria and the goals vanished on a site switch. | Goals were stored as a single app setting string per site. |
| Reports read the same for everyone regardless of role or what the person is working toward. | Prompts had no information about the person. |

## Changes
### Server
- `server/db/todoDatabase.mjs`: new `personal_goals` and `personal_goal_links` tables in the site-independent personal database.
- `server/lib/personalGoals.mjs` (new): goal and profile validation, CRUD, and prompt text (`formatGoalsForReport`, `formatProfileForReport`). Linked tracker items show progress only when **Include My Tracker** is ticked.
- `server/routes/trackerRoutes.mjs`: `GET/POST /api/tracker/goals`, `PUT/DELETE /api/tracker/goals/:id`, `GET/PUT /api/tracker/profile`.
- `server/routes/reportRoutes.mjs`: 1:1 Prep / PWB Review accept `goalIds`; saved goals and the profile go into the system prompt; the archive records `goalIds` and `includeProfile`.
- `server/lib/aiInstructions.mjs`: goals section now handles About the person, saved goals with per-goal evidence guidance ("No evidence in this snapshot"), and keeps free text as extra notes. Output is unchanged when neither is given.

### UI
- `src/Pages/components/goals/GoalsEditor.jsx` (new): two-step guided editor; offers to import old free-text goals and clears that box after saving.
- `src/Pages/components/goals/MyGoals.jsx` (new) and `goals.css`: goal cards on My Tracker.
- `src/Pages/components/ProjectReportPanel.jsx`: saved goals with checkboxes and **Edit goals**; the free-text box becomes "Other goals or notes for this report" once goals exist.
- `src/services/jiraClient.js`: goal and profile client calls; `goalIds` in `generateProjectReport`.

### Docs
- `docs/user/my-tracker.md`, `docs/user/task-management.md`, `docs/user/faq-and-data.md`.

## Test plan
- [x] `node --test tests/personalGoals.test.mjs tests/trackerRoutes.test.mjs tests/aiInstructions.test.mjs`
- [x] `npm test`: 1,085 pass, 4 fail; the 4 failures are the known `tests/combinedWorkReportsClient.test.mjs` failures that also fail on `pilot`.
- [x] `npm run build`
- [x] My Tracker and the goals editor rendered in a browser (no Jira site configured).
- [ ] On a real site: add goals, generate a 1:1 Prep and a PWB Review, and check the goal-by-goal section and the About you wording.
- [ ] Untick a goal in the report panel and confirm it is left out.
- [ ] Import goals from an existing "Your goals" box and confirm the box is cleared after saving.

## Files touched
| Area | Path |
|------|------|
| DB | `server/db/todoDatabase.mjs` |
| Server | `server/lib/personalGoals.mjs`, `server/routes/trackerRoutes.mjs`, `server/routes/reportRoutes.mjs`, `server/lib/aiInstructions.mjs` |
| UI | `src/Pages/components/goals/*`, `src/Pages/MyTracker.jsx`, `src/Pages/components/ProjectReportPanel.jsx`, `src/services/jiraClient.js` |
| Tests | `tests/personalGoals.test.mjs`, `tests/trackerRoutes.test.mjs`, `tests/aiInstructions.test.mjs` |
| Docs | `docs/user/*.md`, `docs/PR_WriteUps/PR_GOALS_AND_PROFILE.md` |
