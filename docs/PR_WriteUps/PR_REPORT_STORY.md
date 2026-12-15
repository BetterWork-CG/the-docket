# PR: Tell your story in 1:1 Prep and PWB Review

## Summary
Makes the 1:1 Prep and PWB Review prompts more relevant to the person and the story they want to tell: a **What story do you want to tell?** box with idea buttons, **Length** and **Meeting with** (manager or skip-level) choices, an optional **Evidence gaps** list, the resolved issues in the period as named evidence, and a goal-by-goal PWB when saved goals exist. Builds on the goals and praise branches.

## Problem
| Symptom | Root cause |
|---------|------------|
| Reports described counts but rarely named what was delivered. | The prompt got totals and open top priorities only, no resolved issues. |
| Every report read the same regardless of the angle the person needed. | No way to say what story, audience or length they wanted. |
| Gaps in evidence were only discovered in the review itself. | Nothing pointed out goals without supporting data. |

## Changes
### Server
- `server/lib/aiInstructions.mjs`: `buildReportShapeSection` (story as a lens that never replaces data, length, skip-level audience, evidence gaps), `CITE_EVIDENCE_RULE`, goal-by-goal PWB structure when saved goals are sent.
- `server/routes/reportRoutes.mjs`: accepts `story`, `reportLength`, `audience`, `includeEvidenceGaps`; adds a "Completed (resolved) issues" section from `summary.completed` (capped and trimmed); records the choices in the report archive.
- `server/lib/jiraSearchFields.mjs`: searches also return `resolutiondate`.

### UI
- `src/Pages/reportSummary.js`: `buildCompletedList` (closed issues, newest resolved first, with parent).
- `src/Pages/components/ProjectReportPanel.jsx` and `goals/goals.css`: story box, idea buttons, Length, Meeting with, Evidence gaps checkbox.
- `src/services/jiraClient.js`: new report options.

### Docs
- `docs/user/task-management.md`.

## Test plan
- [x] `node --test tests/aiInstructions.test.mjs tests/reportSummaryCompleted.test.mjs tests/jiraSearchFields.test.mjs`
- [x] `npm test`: only the 4 known `tests/combinedWorkReportsClient.test.mjs` failures from `pilot`.
- [x] `npm run build`
- [ ] On a real site, generate a PWB Review with saved goals, a story and evidence gaps; check it is goal by goal, cites resolved issue keys and dates, and ends with the gaps list.
- [ ] Generate a short 1:1 Prep for a skip-level and check length and framing.

## Files touched
| Area | Path |
|------|------|
| Server | `server/lib/aiInstructions.mjs`, `server/routes/reportRoutes.mjs`, `server/lib/jiraSearchFields.mjs` |
| UI | `src/Pages/reportSummary.js`, `src/Pages/components/ProjectReportPanel.jsx`, `src/Pages/components/goals/goals.css`, `src/services/jiraClient.js` |
| Tests | `tests/aiInstructions.test.mjs`, `tests/reportSummaryCompleted.test.mjs` |
| Docs | `docs/user/task-management.md`, `docs/PR_WriteUps/PR_REPORT_STORY.md` |
