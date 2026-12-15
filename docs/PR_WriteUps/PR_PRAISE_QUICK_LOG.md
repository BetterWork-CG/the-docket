# PR: Quick log for praise and feedback on My Tracker

## Summary
Adds **+ Quick log** to My Tracker for praise emails, chat messages, feedback and recognition awards, each with a required **date received**, optional source, link and goal. A **Praise & feedback** section lists and filters them. Praise feeds 1:1 Prep / PWB Review (with **Include My Tracker**), Add to chat, and a new Excel sheet. Builds on the goals branch (`gmaxey_goals_profile`).

## Problem
| Symptom | Root cause |
|---------|------------|
| Praise and feedback live in email and chat, so they are hard to find at review time and never reach the review drafts. | The Docket had nowhere to record them. |

## Changes
### Server
- `server/db/todoDatabase.mjs`: `praise_types` (seeded once with generic types) and `praise_entries` in the personal database.
- `server/lib/personalPraise.mjs` (new): validation (date received and text required; links must be http(s) or a Jira key), CRUD, type add/rename/archive.
- `shared/praiseText.mjs` (new): report and chat text, oldest first, with source, goal and link.
- `server/routes/trackerRoutes.mjs`: `/api/tracker/praise` and `/api/tracker/praise-types` routes; export adds a **Praise & feedback** sheet unless `includePraise: false`.
- `server/routes/reportRoutes.mjs`: with **Include My Tracker**, adds praise from the report window plus a rule to quote only logged praise.
- `server/lib/personalGoals.mjs`: deleting a goal clears its praise tag instead of leaving a dangling id.

### UI
- `src/Pages/components/praise/QuickLogDialog.jsx`, `PraiseList.jsx`, `praise.css` (new).
- `src/Pages/MyTracker.jsx`: **+ Quick log** button, **Praise & feedback** section, praise in Add to chat.
- `src/Pages/components/tracker/ExportDialog.jsx`: "Include praise & feedback" checkbox.

### Docs
- `docs/user/my-tracker.md`, `docs/user/faq-and-data.md`.

## Test plan
- [x] `node --test tests/personalPraise.test.mjs tests/trackerRoutes.test.mjs`
- [x] `npm test`: 1,090 pass; only the 4 known `tests/combinedWorkReportsClient.test.mjs` failures from `pilot`.
- [x] `npm run build`
- [x] Quick log dialog and Praise & feedback list rendered in a browser.
- [ ] Log praise with an older date received, add a new type, tag a goal; check the list, filters and Excel sheet.
- [ ] Generate a PWB Review with Include My Tracker and check the praise is quoted with source and date.

## Files touched
| Area | Path |
|------|------|
| DB | `server/db/todoDatabase.mjs` |
| Server | `server/lib/personalPraise.mjs`, `shared/praiseText.mjs`, `server/routes/trackerRoutes.mjs`, `server/routes/reportRoutes.mjs`, `server/lib/trackerWorkbook.mjs`, `server/lib/personalGoals.mjs` |
| UI | `src/Pages/components/praise/*`, `src/Pages/MyTracker.jsx`, `src/Pages/components/tracker/ExportDialog.jsx`, `src/services/jiraClient.js` |
| Tests | `tests/personalPraise.test.mjs`, `tests/trackerRoutes.test.mjs` |
| Docs | `docs/user/my-tracker.md`, `docs/user/faq-and-data.md`, `docs/PR_WriteUps/PR_PRAISE_QUICK_LOG.md` |
