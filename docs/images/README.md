# Documentation images

The [README](../../README.md), the [user guide](../END_USER_GUIDE.md) pages and the [gallery](../GALLERY.md) use the images below.

## Screenshots (`screen-*.png`)

Captured on 2026-12-10 from `pilot` (after PR 70) in headless Chrome at 1600 px wide, light theme unless the name says `-dark` or `-colorblind`. They show the real app running against **synthetic Jira data**: the made-up `DEMO` and `OPS` projects on `demo-docket.example.test` and `demo-ops.example.test`, with invented people (Alex Rivera, Sam Patel, Jordan Lee, Priya Shah, Morgan Diaz). No company issues, names, credentials or real hostnames appear. The `.example.test` hosts are not deployment configuration and are not added to the app's Jira hostname allowlist.

| Image | Shows | Owning code |
| --- | --- | --- |
| `docket-teaser.gif` | 15-second silent tour at the top of the README: Task Management, dark mode, color-blind-friendly priorities, Suggestions, My Tracker, Quick log. Cut from the December 2026 "What's new" video, captured on 2026-12-22 | Several pages |
| `screen-task-management.png`, `-dark` | Header (joke ticker, Mentions of me), Today line, My Tracker line, To Do, calendar | `src/Pages/WorkWeekTasks.jsx`, `src/Pages/components/WorkWeekHeaderBanners.jsx` |
| `screen-header-options.png` | Header options menu with **Edit header settings…** | `WorkWeekHeaderBanners.jsx` |
| `screen-results-table.png`, `-dark`, `-colorblind` | Results table with collapsed rows tinted by P1–P20 | `src/Pages/components/JiraResultsTable.jsx`, `src/Pages/priorityScale.css` |
| `screen-flow-report.png`, `-dark` | My Flow report: suggestions call-out, KPIs, throughput, status breakdown | `src/Components/FlowReport/` |
| `screen-flow-suggestions.png` | Suggestions tab and Suggested Docket queries | `shared/flowSuggestions.mjs`, `src/Components/FlowReport/` |
| `screen-duplicate-check.png` | Create Issue with the Possible existing issues panel | `src/Pages/components/CreateIssueModal.jsx` |
| `screen-week-plan.png` | Help me plan my week: a generated plan with suggested working time and the expanded score key. The plan text came from a stand-in for the AI provider that used the app's real ranked list and scores | `src/Pages/components/WeeklyPlanPanel.jsx`, `shared/workPriorityScore.mjs` |
| `screen-combined-work.png` | Combined Open Work across two saved sites, Managed tasks | `src/Pages/CombinedOpenWork.jsx` |
| `screen-my-tracker.png`, `-dark` | My Tracker goals with pace status, and the To-Do list | `src/Pages/MyTracker.jsx` |
| `screen-settings.png` | Settings page overview | `src/Pages/Settings.jsx` |
| `screen-settings-appearance.png` | Appearance: theme and color-blind-friendly colors | `src/Pages/Settings/components/AppearanceSection.jsx` |
| `screen-settings-header.png` | Work Week header settings | `src/Pages/Settings/components/WorkWeekHeaderSection.jsx` |
| `screen-settings-team-data.png` | Team data with **Use team DB** off | `src/Pages/Settings/components/TeamPriorityDemoSection.jsx` |
| `screen-recovery-notice.png` | **Older browser data has an unknown Jira site** notice with **Dismiss**. Captured at 1240 px wide in a fresh browser profile seeded with unscoped (pre-site) `workWeekTasks*` keys. Dismiss hides the notice without deleting or reassigning that data | `src/utils/siteContextStore.js`, `src/AppRouter.jsx` |

## Older mockups (`mockup-*`)

This was drawn before the UI refresh and still describes the behavior correctly, but the styling is older. It was kept because the screen needs a Gantt source (plan health).

| Visual | PNG | Source | What it explains |
| --- | --- | --- | --- |
| Plan health | [PNG](mockup-gantt-plan-health.png) | rendered from `src/Components/FlowReport/GanttPlanHealth.jsx` | Gantt Plan health: on-time delivery, overdue buckets, items needing attention. |

## Refreshing the screenshots

1. Start the API with a fetch stub that answers Jira requests for an `.example.test` host with synthetic issues, and point it at a throwaway data folder so your own notes and to-dos are untouched:

   ```sh
   JIRA_BASE_URL=https://demo-docket.example.test JIRA_ALLOWED_HOSTS=demo-docket.example.test \
   JIRA_EMAIL=alex.rivera@example.test JIRA_API_TOKEN=demo TASK_MANAGER_USER_DATA=/tmp/docket-demo \
   node --import ./path/to/mock-fetch.mjs server/jiraProxy.mjs
   npx vite
   ```

2. Seed to-dos, tracker items and presets through the local API (`/api/todos`, `/api/tracker/*`, `/api/epic-presets`), then drive Chrome with Playwright: run JQL, set a few priorities, generate the flow report, and take element screenshots. Set `.app-nav { position: static }` first so the sticky nav does not cover element shots.
3. For AI screens (week plan), set a dummy `ANTHROPIC_API_KEY` and have the fetch stub answer `api.anthropic.com/v1/messages` with text built only from the ranked tasks in the request. To show a full Monday–Friday plan, shift the server clock (a `Date` shim loaded with `--import`) and the browser clock (`page.clock.install`) to a Monday.
4. For the recovery notice, open a fresh browser profile, set an unscoped legacy key such as `workWeekTasksJiraPreferences` in `localStorage`, and reload.
5. Themes are stored in `localStorage` (`docket.appearance.theme` = `light` | `dark` | `system`, `docket.appearance.colorblind` = `on` | `off`); reload after changing them.
6. Use synthetic content only. Check each image at full size and at README width, and update captions and alt text when the meaning changes.
7. Commit the images and the documentation that uses them together.

The plan health image is rendered from `GanttPlanHealth.jsx`; re-render it from that component when its layout changes.
