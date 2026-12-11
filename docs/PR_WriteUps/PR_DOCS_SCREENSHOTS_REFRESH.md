# PR: Refresh the docs and replace the mockups with current screenshots

## Summary
The README, user guide and gallery still showed mockups drawn before the UI refresh, and several recent features (Appearance themes, Header options, the Flow report Suggestions tab) were missing or only half documented. This replaces most mockups with screenshots of the current `pilot` app running against synthetic Jira data, and updates the docs to match.

## Problem
| Symptom | Root cause |
|---------|------------|
| Images in the README and guides looked nothing like the app | Mockups were redrawn on 2026-10-29, before the UI refresh (PR 66) |
| No docs for Light / Dark / Match system or color-blind-friendly colors | Shipped in PR 66 without user docs |
| Suggestions tab (PR 68) not described | Only the Suggested Docket queries part (PR 69/70) was documented |
| Task Management diagram and a few labels out of date | Joke ticker moved on top, Header options menu, "Settings → Task Management header" renamed, mention badge no longer purple |

## Changes
### Images (`docs/images/`)
- 17 new `screen-*.png` screenshots: Task Management header and results table (light, dark, color-blind), Header options, My Flow report (light, dark) and Suggestions, Create Issue duplicate check, Combined Open Work across two sites, My Tracker (light, dark), Settings overview, Appearance, Work Week header, Team data.
- Removed the replaced mockups: Combined Work, Team data, duplicate check (PNG + SVG) and Flow Report.
- Week plan is a real screenshot too: a stand-in for the AI provider wrote the plan text from the app's real ranked list and scores.
- Kept one older mockup (plan health) because it needs a Gantt source. It is labeled as an older mockup. The recovery notice is now a real screenshot (`screen-recovery-notice.png`).
- `docs/images/README.md` rewritten: what each screenshot shows, its owning code, and how to refresh them with synthetic data.

### Docs
- `README.md`: new hero image, Appearance and header banners in the tab summary, Flow report Suggestions mention.
- `docs/GALLERY.md`: rebuilt around the new screenshots, grouped by page, with a light/dark/color-blind section.
- `docs/user/getting-started.md`: new **Appearance** and **Work Week header** sections, Settings and Team data screenshots.
- `docs/user/task-management.md`: new screenshot and layout diagram, Header options, results table screenshot, color-blind priority colors, label fixes.
- `docs/user/flow-report.md`: new **Suggestions tab** section (kinds, thresholds, evidence) and screenshots.
- `docs/user/my-tracker.md`, `combined-work.md`, `create-issue.md`, `week-plan.md`, `END_USER_GUIDE.md`: screenshots and index wording.
- `docs/dev/frontend.md`: replaced the stale hex-value token table with a **Design tokens and themes** section (`tokens.css`, `themes.css`, `themePreference.js`, `useAppearance`).

### Not documented (not on pilot yet)
News & weather ticker, Quick log of praise, goals editor, End of day, Week in review, calendar import and Connect an AI tool (MCP) are still on unmerged branches. Their docs should land with those PRs.

## Test plan
- [x] Every image link in README and `docs/` resolves (script check).
- [x] `node --test tests/publicRepoPlaceholders.test.mjs` passes (no real hostnames or names).
- [ ] Skim the gallery on GitHub at README width for legibility.

## Files touched
| Area | Path |
|------|------|
| Images | `docs/images/screen-*.png`, `docs/images/README.md` |
| User docs | `README.md`, `docs/GALLERY.md`, `docs/END_USER_GUIDE.md`, `docs/user/*.md` |
| Dev docs | `docs/dev/frontend.md` |
