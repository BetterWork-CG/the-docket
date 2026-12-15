# PR: Week in review and End of day

## Summary
Adds **Week in review** (My Tracker) and **End of day** (Task Management): on-click drafts built from the user's Jira activity plus their To-Dos, tracked time, praise and saved end-of-day notes. Both are plain text with an optional **Polish with AI**, **Copy**, and save. Saved weeks go to Past Reports and can be included in 1:1 Prep / PWB Review. Builds on the goals, praise and report-story branches.

## Problem
| Symptom | Root cause |
|---------|------------|
| Year-end reviews depend on a live JQL that loses reassigned or older work. | Nothing kept a record of each week. |
| Daily updates are rewritten by hand from Jira and notes. | No draft from the user's own activity. |

## Changes
### Server
- `server/lib/workActivity.mjs` (new): week range, activity JQL (resolved, status changed, `updatedBy(currentUser())`, open), the user's own comments in range, blockers (status contains "block" or flagged), and Markdown builders; failed searches become notices.
- `server/lib/eodNotes.mjs` (new) and `eod_notes` table in the personal database.
- `server/routes/reviewRoutes.mjs` (new): `GET /api/review/week`, `POST /api/review/week/save` (replaces the same week), `GET /api/review/day`, `POST /api/review/day/save`, `POST /api/review/polish`.
- `server/lib/aiInstructions.mjs`: `buildReviewPolishSystemPrompt` (only what is in the notes).
- `server/routes/reportRoutes.mjs`: `includeSavedWeeks` adds saved weeks inside the report window; registers the review routes with the same AI helper.

### UI
- `src/Pages/components/review/ReviewDraftDialog.jsx`, `review.css` (new).
- `src/Pages/MyTracker.jsx`: **Week in review** button; `TaskManagerHeaderPanel.jsx`: **End of day** button.
- `src/Pages/components/ProjectReportPanel.jsx`: "Include my saved Week in review notes for this period".
- `src/Pages/ReportArchive.jsx`: "Week in review" label.

### Docs
- `docs/user/my-tracker.md`, `docs/user/task-management.md`, `docs/user/faq-and-data.md`.

## Test plan
- [x] `node --test tests/weekInReview.test.mjs`
- [x] `npm test`: only the 4 known `tests/combinedWorkReportsClient.test.mjs` failures from `pilot`.
- [x] `npm run build`
- [x] Week in review dialog rendered in a browser (no Jira site configured).
- [ ] On a real site, build this week and last week; check resolved, moved forward, comments and goal grouping. Save, rebuild and save again (replace prompt).
- [ ] Build End of day, save it, and confirm Week in review lists it.
- [ ] Polish with AI and Undo polish; generate a PWB Review with saved weeks included.

## Files touched
| Area | Path |
|------|------|
| Server | `server/lib/workActivity.mjs`, `server/lib/eodNotes.mjs`, `server/routes/reviewRoutes.mjs`, `server/lib/aiInstructions.mjs`, `server/routes/reportRoutes.mjs`, `server/db/todoDatabase.mjs` |
| UI | `src/Pages/components/review/*`, `src/Pages/MyTracker.jsx`, `src/Pages/components/TaskManagerHeaderPanel.jsx`, `src/Pages/components/ProjectReportPanel.jsx`, `src/Pages/ReportArchive.jsx`, `src/services/jiraClient.js` |
| Tests | `tests/weekInReview.test.mjs` |
| Docs | `docs/user/*.md`, `docs/PR_WriteUps/PR_WEEK_IN_REVIEW_EOD.md` |
