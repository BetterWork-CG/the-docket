# PR: Review evidence, PWB reports and My work reports

## Summary
Helps people gather evidence of their work through the year and turn it into 1:1 Prep and PWB Review reports. The reports are built from the person's own Jira work, goals and notes, stick to that data, and ask follow-up questions instead of guessing. The branch also adds calendar import, reviewed Jira updates and an MCP server for AI tools.

## Problem
| Symptom | Root cause |
|---------|------------|
| 1:1 Prep and PWB Review read as generic | They centred on query totals, not on what the person did, their goals or feedback they received |
| Drafts could include details nobody supplied | The prompts banned invented metrics and names, but not invented outcomes, impact or reasons |
| Finished PWB, 1:1 Prep and Week in review reports were hard to find again | They were saved but filtered out of the Past Reports list |
| Evidence was scattered | There was no one place for goals, praise, meetings and end-of-day notes |

## Changes
### Goals, praise and calendar (My Tracker)
- **My goals** and an optional **About you** profile, shared by 1:1 Prep and PWB Review.
- **+ Quick log** for praise and feedback, with a filterable list and an Excel sheet.
- **Calendar**: import an .ics file or a published link. Meetings show on Task Management, can be logged as hours, and are planned around in week plans.

### Week in review, End of day and Jira updates
- **Week in review** and **End of day** drafts from Jira activity, To-Dos, tracked time, praise and notes.
- **Updates to review**: drafted Jira comments, shown per task in the results table. Nothing posts until the user clicks **Post to Jira** and confirms.

### MCP server
- `npm run mcp` lets AI tools on the same computer read work, goals and meetings, and add To-Dos, tracked time and praise.
- Task updates from an AI tool are only queued for review. No MCP tool can post to Jira.
- Adds the `@modelcontextprotocol/sdk` and `zod` dependencies.

### 1:1 Prep and PWB Review
- Built from the person's own contributions first, with query totals as background.
- Choices for story, length, reader and tone, plus plainer writing rules.
- Optional follow-up questions, and an "anything else to add" box, with a revise step for each.
- **Stick to the data**: prompts forbid added outcomes, impact, reasons or percentages. Missing details become a question, or are left out when questions are off.
- Reports can be named, edited, saved and reopened.

### Past Reports
- New **My work reports** and **All reports** tabs.
- My Flow report is saved automatically. **Delete all** keeps Saved reports and Week in review notes.

### Task Management
- End of day no longer overlaps the calendar toggle.

## Test plan
- [x] Test-merged with the latest `pilot`: no conflicts
- [x] Full test suite on that merge, run with `node --test`: 1202 pass, 10 skipped, 6 fail. The same 6 fail on `pilot` without this branch
- [x] Production bundle builds (`vite build`)
- [x] Desktop app starts and its local API responds
- [ ] Generate a PWB Review and a 1:1 Prep with real data; check that nothing is added that isn't in the data
- [ ] Answer follow-up questions and revise; repeat with questions turned off
- [ ] Save a report and reopen it from Past Reports
- [ ] Import an .ics file and check today's meetings
- [ ] Draft a Jira update and post it to a test issue
- [ ] Connect an AI tool over MCP and confirm its update is only queued

## Files touched
| Area | Path |
|------|------|
| Report prompts and evidence | `server/lib/aiInstructions.mjs`, `server/lib/reviewEvidence.mjs`, `server/routes/reportRoutes.mjs` |
| Goals, praise, calendar | `server/lib/personal*.mjs`, `server/lib/icsCalendar.mjs`, `src/Pages/components/{goals,praise,calendar}/` |
| Drafts and Jira updates | `server/lib/weekReview.mjs`, `server/lib/taskUpdates.mjs`, `src/Pages/components/{review,updates}/` |
| MCP | `mcp/docket-mcp.mjs`, `server/routes/mcpRoutes.mjs`, `src/Pages/Settings/components/ConnectAiToolSection.jsx` |
| Past Reports | `src/Pages/ReportArchive.jsx`, `server/lib/reportArchive.mjs` |
| Local data | `server/db/schema.mjs`, `server/db/todoDatabase.mjs` |

More detail on each feature is in the `PR_GOALS_AND_PROFILE`, `PR_PRAISE_QUICK_LOG`, `PR_REPORT_STORY`, `PR_WEEK_IN_REVIEW_EOD`, `PR_TASK_UPDATES`, `PR_DOCKET_MCP` and `PR_CALENDAR_ICS` write-ups.
