# PR: Updates to review and Draft a Jira update

## Summary
Adds **Updates to review** on Task Management: Jira comments drafted from pasted commits, PR/MR descriptions, notes or AI chat summaries (**+ Draft an update**), each editable and posted only when the user clicks **Post to Jira** and confirms. The same queue accepts updates from an AI tool (`source: "mcp"`), ready for The Docket MCP server. Builds on the earlier review-evidence branches.

## Problem
| Symptom | Root cause |
|---------|------------|
| People copy commit lists and AI summaries into Jira comments by hand, or let an AI post straight to Jira. | No drafting step inside The Docket, and no review queue. |

## Changes
### Server
- `server/db/schema.mjs`: `task_update_drafts` table (pending, posted, dismissed).
- `server/lib/taskUpdates.mjs` (new): queue, edit, dismiss, mark posted; best-effort secret redaction (bearer tokens, `key=value` secrets, GitHub/GitLab/AWS/Databricks/Slack tokens, private keys).
- `server/routes/taskUpdateRoutes.mjs` (new): `GET /api/updates`, `POST /api/updates/draft` (reads the issue, drafts with AI, queues), `POST /api/updates` (queue as-is, for AI tools), `PUT /api/updates/:id`, `POST /api/updates/:id/dismiss`, `POST /api/updates/:id/post` (the only path that posts; guards double posts; a failed post leaves it pending).
- `server/lib/aiInstructions.mjs`: `buildTaskUpdateSystemPrompt` and `TASK_UPDATE_STYLE_RULES`.
- `server/routes/reportRoutes.mjs`: registers the task update routes with the shared AI helper.

### UI
- `src/Pages/components/updates/UpdatesToReview.jsx`, `updates.css` (new); mounted in `src/Pages/WorkWeekTasks.jsx`. Refreshes every minute so queued updates appear.
- `src/services/jiraClient.js`: client calls; `draft` and `polish` posts are not queued as site saves.

### Docs
- `docs/user/task-management.md`.

## Test plan
- [x] `node --test tests/taskUpdates.test.mjs tests/siteOperationState.test.mjs`
- [x] `npm test`: only the 4 known `tests/combinedWorkReportsClient.test.mjs` failures from `pilot`.
- [x] `npm run build`
- [x] Updates to review rendered in a browser with a queued update.
- [ ] On a real site, draft an update from a `git log --oneline` paste, edit it, post it, and check the Jira comment.
- [ ] Dismiss one; try posting with a bad issue key and check the error.

## Files touched
| Area | Path |
|------|------|
| Server | `server/db/schema.mjs`, `server/lib/taskUpdates.mjs`, `server/routes/taskUpdateRoutes.mjs`, `server/lib/aiInstructions.mjs`, `server/routes/reportRoutes.mjs` |
| UI | `src/Pages/components/updates/*`, `src/Pages/WorkWeekTasks.jsx`, `src/services/jiraClient.js` |
| Tests | `tests/taskUpdates.test.mjs` |
| Docs | `docs/user/task-management.md`, `docs/PR_WriteUps/PR_TASK_UPDATES.md` |
