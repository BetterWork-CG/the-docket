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

## Test plan
- [x] `npm test`: 1076 pass, 4 fail. All 4 are the known combinedWorkReportsClient failures on pilot.
- [x] `npx vite build`
- [x] Screenshots of every tab before and after (local, no Jira)
- [ ] With Jira: open Mentions, mark seen, Show seen, Refresh; toggle each banner from Header options and from Settings; check the results table priority row colors

## Files touched
| Area | Path |
|------|------|
| Tokens and theme | `src/styles/tokens.css`, `src/styles/semantic-theme.css`, `src/main.jsx`, `src/index.css` |
| Header | `src/AppRouter.jsx`, `src/AppRouter.css` |
| Banners | `src/Pages/components/WorkWeekHeaderBanners.jsx`, `src/Pages/workWeekTaskElements.css` |
| Section headings | `src/Components/CollapsibleSection.jsx`, `src/Components/collapsible.css`, pages using it |
| Token migration | all page stylesheets except `priorityScale.css` |
| Dependency | `package.json`, `package-lock.json` (`@fontsource-variable/inter`) |
