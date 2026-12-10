# PR: The Docket supports 10 JQL slots with "my open" and "my year" defaults

## Summary
The Docket card's JQL count now goes up to 10 optional slots instead of 5. New setups (and **Reset Saved Queries**) start with two queries: the user's open issues, and every issue the user owned this calendar year, including ones handed off to someone else.

## Problem
| Symptom | Root cause |
|---------|------------|
| Could not save more than 5 queries | `MAX_JQL_SLOTS = 5` in `src/utils/workWeekStorage.js` |
| Default was a single "everything assigned to me" query | `DEFAULT_JQLS` only filled slot 1 |
| Work reassigned to someone else disappeared from "my" queries | `assignee = currentUser()` only sees the current assignee |

## Changes
### `src/utils/workWeekStorage.js`
- `MAX_JQL_SLOTS` 5 → 10; default arrays are padded to the slot count.
- `DEFAULT_JQL_COUNT` 1 → 2.
- Slot 1 **My Open Issues**: `assignee = currentUser() AND statusCategory != Done ORDER BY updated DESC`
- Slot 2 **My Issues This Year**: `(assignee = currentUser() AND updated >= startOfYear()) OR assignee WAS currentUser() DURING (startOfYear(), now()) ORDER BY updated DESC`
- Saved preferences are untouched: existing users keep their slots 1–5 and get empty slots 6–10. Reset Saved Queries applies the new defaults.

### Docs
- `docs/user/task-management.md`, `README.md`: 1–10 slots and the new defaults.

## Test plan
- [x] `node --test tests/workWeekStorage.test.mjs` (10 slots, count clamp, defaults, padding of saved 5-slot prefs, editor row up to slot 10)
- [x] Full suite: only the known baseline failures (combinedWorkReportsClient x4)
- [x] `vite build`
- [ ] Manual: JQL count dropdown shows 1–10; Reset Saved Queries shows the two defaults; both run against Jira Cloud

## Files touched
| Area | Path |
|------|------|
| Client | `src/utils/workWeekStorage.js` |
| Tests | `tests/workWeekStorage.test.mjs` |
| Docs | `docs/user/task-management.md`, `README.md`, `docs/PR_WriteUps/PR_JQL_SLOTS_TEN.md` |
