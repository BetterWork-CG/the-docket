# PR: "Edit header settings…" option in the Task Management header menu

## Summary
Adds an **Edit header settings…** link at the bottom of the Task Management **Header options** menu. It opens Settings with the **Work Week header** section already expanded, scrolled into view and outlined, so the lookback window and other header settings are one click away.

Stacked on `ui-refresh-foundation` (PR #66), which introduced the **Header options** menu.

## Problem
| Symptom | Root cause |
|---------|------------|
| The header menu only has on/off checkboxes; changing the mentions lookback (or reading what each banner does) means finding Settings and opening the right collapsed section by hand | No link from the header to its Settings section, and Settings sections can't be opened from a URL |

## Changes
### Navigation
- `src/utils/settingsNavigation.js`: `buildSettingsHref(sectionId)` → `/settings?section=<id>`, `getRequestedSettingsSection(searchParams)`, and `SETTINGS_SECTIONS.workWeekHeader`.

### UI
- `WorkWeekHeaderBanners.jsx`: **Edit header settings…** link under the three checkboxes in the Header options menu (separated by a divider; styles in `workWeekTaskElements.css`).
- `Settings/index.jsx`: reads `?section=` and tells `WorkWeekHeaderSection` it is the focused section.
- `SettingsSection.jsx`: optional `id` (rendered as `settings-<id>`) and `focused` props. A focused section opens, scrolls into view and gets an orange outline (`settingsSection.css`). Other sections are unchanged.

### Docs
- `docs/user/task-management.md`: mentions the new menu option.

## Test plan
- [x] `npx vite build` passes.
- [x] New `tests/settingsNavigation.test.mjs` (href with/without a section, reading the param).
- [x] Headless Chrome against `vite` + local API: open Header options → click **Edit header settings…** → URL is `#/settings?section=work-week-header`, the Work Week header section is open, outlined and in view.
- [ ] On the Mac app: same flow, and plain **Settings** (gear icon) still opens with every section collapsed.

## Files touched
| Area | Path |
|------|------|
| Navigation helper | `src/utils/settingsNavigation.js` |
| Header menu | `src/Pages/components/WorkWeekHeaderBanners.jsx`, `src/Pages/workWeekTaskElements.css` |
| Settings | `src/Pages/Settings/index.jsx`, `src/Pages/Settings/components/SettingsSection.jsx`, `src/Pages/Settings/components/WorkWeekHeaderSection.jsx`, `src/Pages/Settings/components/settingsSection.css` |
| Tests | `tests/settingsNavigation.test.mjs` |
| Docs | `docs/user/task-management.md`, `docs/PR_WriteUps/PR_HEADER_OPTIONS_EDIT.md` |
