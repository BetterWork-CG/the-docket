# PR: Suggestions tab on the Flow report (status, escalation, blockers)

## Summary
The Flow report gets a **Suggestions** tab next to the existing report. For each open issue it points out when the person may want to change the status, escalate, add a blocker or clear one, and shows the evidence: the comment it read, the blocker links and the Flagged field. Suggestions are advisory only. Nothing is written to Jira.

## Problem
| Symptom | Root cause |
|---------|------------|
| The report shows stalled work but not what to do about it | Takeaways only use status-change age; comments and blockers were never read |
| A comment says "merged" or "waiting on another team" while the Jira status says otherwise | The report had no comment or blocker data to compare with the status |

## Changes
### `shared/flowSuggestions.mjs` (new, pure)
- `evaluateIssue` checks one open issue against its recent comments (only those since its last status change), its `is blocked by` / `blocks` links and the Flagged field:
  - **Change status**: latest comment says done / merged / deployed but the issue is open; says ready for review but not in a review status; says work started but still To Do; In Progress for the stalled period with no comment in that time (move back, add a blocker or close).
  - **Add a blocker**: a recent comment talks of waiting / blocked / depends on, but there is no flag and no open `is blocked by` link; or the status is Blocked / On hold with nothing recorded.
  - **Clear a blocker**: flagged or Blocked, but every blocking issue is now closed, or a recent comment says it was unblocked.
  - **Escalate**: 7+ days past due; past due and waiting; blocked 14+ days; waiting 14+ days since the last comment with no blocker recorded; high priority with no status change for the stalled period and no recent comment.
- Phrases preceded by a negation ("not merged yet", "isn't fixed") are ignored. A newer "waiting" comment wins over a "done" one. A cleared blocker is suggested for clearing, not escalation. Unread comments never count as silence.
- `computeFlowSuggestions` sorts by severity (high, medium, low) and caps the list at 40, with counts per kind.

### `server/lib/flowReport.mjs`
- Search now asks for `issuelinks`; `normalizeJiraIssue` keeps blocking links with the linked issue's closed state.
- `attachSuggestionSignals` (called from `fetchFlowIssues`, also used by the combined-sites report) reads, for open issues only: the Flagged field via one `key in (...) AND Flagged is not EMPTY` search per 100 keys (unknown if the site has no Flagged field), and the 5 newest comments for up to 80 issues, overdue and in-flight work first, 6 at a time.

### `shared/flowMetrics.mjs`
- `computeFlowReport` adds `data.suggestions` when signals are present (older saved reports have none and show a "regenerate" note). It covers the Markdown export (new "Suggested actions" table) and the AI summary context.

### UI
- `FlowReport.jsx`: Report / Suggestions tabs. `SuggestionsPanel.jsx` lists each suggestion with its issue link, status, action, reason, linked blockers and the quoted comment (author, date, age), filterable by kind.
- The `.html` download includes both tabs.
- Issue keys never stand alone: every referenced key (open-work parent column, progress by parent, takeaways, blocking issues) shows the issue title with a Jira link (`IssueRef` in `parts.jsx`, titles from `data.titles`, also in the Markdown export).
- Suggestions stand out: a bold call-out at the top of the Report tab (count, high-priority count, top 3 actions, "View suggestions" button), a red count badge on the Suggestions tab, the action as a large bold line on each card (escalations in red, cleared blockers in green), and a bold "Suggested action" column in the Open work table.
- Each suggestion shows the issue title and a "What it is" line: the first paragraph of the description (up to 240 characters), read with one search per 100 open issues.

## Test plan
- [x] `node --test tests/flowSuggestions.test.mjs` (19 new cases: each rule, negation, stale comments, flag unknown, combined report wiring)
- [x] `tests/flowReport.test.mjs` and `tests/combinedFlowReport.test.mjs` updated for the extra Flagged and comment requests
- [x] `npm test`: only the 4 known `combinedWorkReportsClient` failures, the same on `pilot`
- [x] `npm run build` and `npm run check:jira-client-exports`
- [ ] Generate My Flow report against a real Jira site and check the Suggestions tab against a few issues

## Files touched
| Area | Path |
|------|------|
| Rules | `shared/flowSuggestions.mjs` |
| Fetch | `server/lib/flowReport.mjs` |
| Report data / export | `shared/flowMetrics.mjs` |
| UI | `src/Components/FlowReport/FlowReport.jsx`, `SuggestionsPanel.jsx`, `FlowReport.css`, `FlowReportSection.jsx` |
| Tests | `tests/flowSuggestions.test.mjs`, `tests/flowReport.test.mjs`, `tests/combinedFlowReport.test.mjs` |
