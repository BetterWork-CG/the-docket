# PR: "Mentions of me" call-out in the Task Management header

## Summary
Adds a **Mentions of me** banner to the top of Task Management that lists recent Jira comments and issue descriptions where someone else @-tagged you, with a per-item **Seen** button, **Mark all seen** and **Show seen**. It's on by default and looks back 14 days (7, 14, 30 or 90 in Settings → Work Week header).

## Problem
| Symptom | Root cause |
|---------|------------|
| Requests addressed to you in Jira comments are easy to miss | The app had no view of where you are @-mentioned |
| JQL alone can't answer "who tagged me this week" | `comment ~ currentUser()` finds issues but can't filter by comment date, and text matching can be loose |

## Changes
### Server
- `server/lib/jiraMentions.mjs`: runs `(comment ~ currentUser() OR description ~ currentUser()) AND updated >= -Nd AND statusCategory != Done` (up to 100 issues), then reads each candidate's comments (5 at a time) and keeps only those whose ADF body has a `mention` node for your `accountId`, written by someone else inside the window. Descriptions count when they hold the mention node, the issue was updated in the window, and the reporter is someone else.
- `server/routes/mentionRoutes.mjs`: `GET /api/jira/mentions?days=` and `POST /api/jira/mentions/seen` (`{ ids, seen }`).
- `server/db/schema.mjs`: new site SQLite table `mention_seen` (per saved site; rows older than 180 days are pruned).

### UI
- `MentionsCalloutBanner.jsx` + `useMentionsCallout.js`: collapsible banner with a new-count badge (also shown next to the header checkbox), author, relative time, snippet, Seen / Mark new, Refresh, and a 15-minute auto refresh.
- Header preferences gain `showMentionsBanner`, `mentionsBannerOpen`, `mentionLookbackDays`, `showSeenMentions`. Settings → Work Week header gets the toggle and lookback select.

### Docs
- README, END_USER_GUIDE / `docs/user/task-management.md`, DEVELOPER_GUIDE (`architecture`, `jira-and-api`, `data-and-storage`, `frontend`, `repo-layout`), JIRA_SETUP, and this write-up in `docs/PR_WriteUps/PR_MENTIONS_CALLOUT.md`.

## Test plan
- [x] `node --check` on changed server and hook files; `npx vite build` passes.
- [x] New tests: `tests/jiraMentions.test.mjs` (ADF mention matching, lookback, own/old/no-tag comments excluded, failed search) and `tests/mentionRoutes.test.mjs` (list, mark seen, mark new, empty request). `npm test`: only the 4 existing `combinedWorkReportsClient` failures remain.
- [ ] Against a live Jira Cloud site: get tagged in a comment, confirm it appears with the right author and snippet, mark it seen, refresh, and confirm it stays hidden until **Show seen** is ticked.
