# PR: UI refresh, part 1 (tokens, calmer header, banners, typography)

## Summary
First slice of the UI modernization. It adds shared design tokens, a flat app header, calmer Task Management banners and one bundled typeface. It is visual only: every control, toggle and workflow behaves as before.

## Problem
| Symptom | Root cause |
|---------|------------|
| App looks dated and inconsistent | 30 font sizes, 85 hard-coded copies of the brand blue, no shared color variables |
| Header is loud | Gradient bar, glow shadows, yellow text, a cog that spins nonstop |
| Up to three banners stack above the work | Checkbox row plus gradient Mentions, joke and due-date cards |
| Font changes between pages and fails offline | Semantic UI loads Lato from Google Fonts; Settings falls back to the system font |
| Dark mode is not possible | Colors are literals in every stylesheet |

## Changes
### Tokens (`src/styles/tokens.css`)
- CSS variables for brand, neutrals, status, type scale (12 to 28px), spacing, radius, shadow and focus ring.
- Page stylesheets now use these variables for the slate neutrals and the brand colors, and for every `font-size` (nothing below 12px).
- The 1 to 20 priority colors in `priorityScale.css` are untouched, because they encode data.

### Contrast pass (after review)
- Page background is a cool gray (`--color-canvas` #e8edf3) so white cards stand out. Borders are stronger, and cards have a soft shadow.
- Section headers sit on a tinted band (`--color-band`), and results-table headers use a darker head (`--color-thead`).
- The Mentions banner is light blue (stronger when there are new mentions), and the due-dates banner is light amber. The nav bar has a hairline shadow.

### Lumen brand guide pass (after review)
- Colors now follow the Lumen brand guide. Tokens carry its primaries (Lumen Orange #FB8429, Deep Orange #F95E4A, Deep Yellow #FDD219, Dark Teal #0F3133), secondaries (Bright Teal, Seafoam, Pale Yellow), neutrals (Light Grey, Platinum, Silver, Nickel, Iron) and Web Links Teal. Lumen Orange was #FB9429 in a few places and is corrected to #FB8429.
- Lumen blue is kept for the logo only. The guide says never to use it as a background or the dominant color, so links, active states, focus rings and tinted panels use Web Links Teal and seafoam tints, including the leftover page-level blues.
- Warm colors lead: primary buttons are Lumen Orange with dark teal text (white on orange fails AA), section headers have an orange marker, and today's date is orange. The nav bar is Dark Teal with an orange bottom edge and a yellow active marker.
- The page background is Platinum, with white cards and Silver borders. Mentions uses seafoam, and the due-dates banner uses pale yellow.
- The joke ticker uses the guide's yellow-to-orange gradient instead of a new three-color one.
- Every text pair was checked against WCAG AA. Two greys between Iron and Nickel are added for small helper text, because Nickel passes only for large text.
- Not changed: the 1 to 20 priority colors, the status and workload data colors, and the Flow Report's blue links (the guide allows blue for select links).

### Clean, cool neutrals (after review)
- In light mode, the page background is a cool neutral grey (#EDF0F3). White cards stand out against it with Silver borders and a soft shadow. An earlier warm-grey and beige-band version was dropped because it didn't look clean.
- Section headers use the guide's Light Grey (#FAFAFA) with a Silver divider and a thin Lumen Orange marker on the left. Nested panels, such as To Do and the calendar, are Light Grey with Silver borders.
- Orange and yellow appear only as accents: buttons, the active nav item, section markers, and today on the calendar.

### Appearance: light, dark, match system, and color-blind friendly
- **Settings > Appearance** (open by default) has three theme choices: Light, Dark and Match system. A separate **Color-blind-friendly colors** switch works with either theme. The nav bar also has a sun/moon button that switches between light and dark.
- The choice is saved in localStorage (`docket.appearance.theme`, `docket.appearance.colorblind`). `initAppearance()` in `main.jsx` sets `data-theme` and `data-cvd` on `<html>` before the first render, so the page doesn't flash the wrong theme. Match system follows the OS setting live.
- `src/styles/themes.css` redefines the tokens for dark mode. It also styles Semantic UI segments, tables, forms, inputs, dropdowns, modals, menus, messages and labels for dark mode.
- To make dark mode work, the remaining hard-coded neutrals, whites, status reds, greens and ambers in page stylesheets and inline JSX styles are now tokens (`--color-surface`, `--color-surface-alt`, `--color-*-soft`, `--color-fill-ok/near/over`, …).
- **Priority colors:** in light mode, the 1–20 colors in `priorityScale.css` are unchanged. Dark mode keeps the same hues, darkens the row tints and uses light text. Priority selects stay light chips with dark text.
- **Color-blind mode:**
  - Priority rows and badges use a single Lumen Orange lightness scale, from strong at P1 to light at P20. The P number on each badge still shows the exact value.
  - Good, near-limit and over-limit (text and bars) use the Okabe-Ito colors blue, orange and vermillion.
  - Status charts switch to Okabe-Ito through `statusScale.js`.
- **Contrast:** an automated check of every visible text element on all 7 pages, in all four combinations, found no text below WCAG AA. That run was local, without Jira. Fixing it also cleared older failures: Semantic's default blue links (now Web Links Teal), Semantic's green "Active" label, and light grey helper text.

### Semantic UI theme (`src/styles/semantic-theme.css`)
- Loaded after `semantic.min.css`. It sets Inter on Semantic components, uses the AA-contrast brand shade for primary buttons, and applies token borders, radius and focus rings. Markup and behavior are unchanged.

### Header (`src/AppRouter.css`)
- White 52px bar with a hairline border. Nav labels are 14px, and the active page has a brand underline.
- The Jira site switcher and background jobs show as neutral chips. The settings cog no longer spins all the time.

### Task Management banners
- The "Header banners" checkboxes moved into a small **Header options** menu. They are the same three checkboxes, and they are still in Settings too.
- Mentions, due dates and the joke ticker drop their gradients and shadows. The joke ticker is now one quiet line. Mentions with new items get a light brand tint.

### Typography and icons
- Inter is bundled with `@fontsource-variable/inter`, so it works offline in Electron (`font-src 'self'`).
- Emoji in section headings are replaced with line icons from `react-icons/fi` through a new `icon` prop on `CollapsibleSection`. The Chat and Project Managers page titles no longer have emoji.

### Task Management follow-ups (after review)
- **Edit header settings…**: the Header options menu has a new link that opens Settings and scrolls to the Work Week header section (`src/utils/settingsNavigation.js`).
- **Joke ticker**: merges `gmaxey_joke_filter`. Dad jokes come first, with JokeAPI (puns only) as the backup, and a kid-friendly and family-hardship blocked-terms filter. The ticker renders first in the header.
- **Header panel**: the banner area is one framed panel with a divider under Header options. The joke ticker sits on a soft strip with a yellow accent bar. Banners are 4px apart.
- **Banner order**: joke ticker, My upcoming due dates, then Mentions of me.
- **Help me plan my week** starts collapsed on every load.
- **Results panel**: the results section is its own framed panel with a dark-teal top bar. On Combined Open Work, a divider separates the site picker and Flow report from the results.
- **Managed tasks / List**: a segmented pill switch; the selected side is filled dark teal with white text.
- **Fix**: while Combined Open Work was showing, running a query (Run, Ctrl+Enter, quick pick, shared program) left the Combined view up, so the results table looked stale. Running a query now switches back to the query tabs.

## Test plan
- [x] `npm test`: 1076 pass, 4 fail. All 4 are the known combinedWorkReportsClient failures on pilot.
- [x] `npx vite build`
- [x] Screenshots of every tab before and after (local, no Jira)
- [x] Automated WCAG AA text-contrast check of all 7 pages in Light, Dark, Light + color-blind and Dark + color-blind (local, no Jira)
- [x] Screenshots of Task Management and Settings in each mode (local, no Jira)
- [ ] With Jira: check the results table, priority rows, status charts and capacity bars in each mode
- [ ] With Jira: open Mentions, mark seen, Show seen, Refresh; toggle each banner from Header options and from Settings; check the results table priority row colors
- [x] Follow-ups: `npx vite build`; `tests/settingsNavigation.test.mjs` and `tests/jokeFeed.test.mjs` pass (15/15). The full suite has 185 local failures, the same count before and after; all come from `better-sqlite3` being built for another Node version (`npm rebuild better-sqlite3`).
- [ ] With Jira: with Combined Open Work showing, run a query or pick a quick pick and confirm the table switches to that query's results

## Files touched
| Area | Path |
|------|------|
| Tokens and theme | `src/styles/tokens.css`, `src/styles/semantic-theme.css`, `src/main.jsx`, `src/index.css` |
| Header | `src/AppRouter.jsx`, `src/AppRouter.css` |
| Banners | `src/Pages/components/WorkWeekHeaderBanners.jsx`, `src/Pages/workWeekTaskElements.css` |
| Section headings | `src/Components/CollapsibleSection.jsx`, `src/Components/collapsible.css`, pages using it |
| Token migration | all page stylesheets except `priorityScale.css` |
| Appearance modes | `src/styles/themes.css`, `src/utils/themePreference.js`, `src/hooks/useAppearance.js`, `src/Pages/Settings/components/AppearanceSection.jsx`, `src/utils/statusScale.js` |
| Follow-ups | `src/Pages/components/WorkWeekHeaderBanners.jsx`, `src/Pages/workWeekTaskElements.css`, `src/Pages/WorkWeekTasks.jsx`, `src/Pages/CombinedOpenWork.jsx`, `src/Pages/combinedOpenWork.css`, `src/Pages/components/WeeklyPlanPanel.jsx`, `src/Pages/Settings/*`, `src/utils/settingsNavigation.js`, `server/lib/jokeFeed.mjs`, `server/lib/jokeBlockedTerms.mjs` |
| Dependency | `package.json`, `package-lock.json` (`@fontsource-variable/inter`) |
