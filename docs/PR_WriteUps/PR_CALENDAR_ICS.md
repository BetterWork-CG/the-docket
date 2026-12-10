# PR: Calendar import (.ics file or link)

## Summary
Adds **📅 Calendar** on My Tracker: import an .ics calendar file (Outlook, Apple, Google) or a published https/webcal link. With a calendar imported, Task Management shows **Today's meetings**, End of day and Week in review count meeting time, a past meeting can be logged as hours in My Tracker in one click (for example a training session), and the MCP server gets a read-only `get_my_meetings` tool. No Microsoft sign-in or IT app registration is needed; a Microsoft Graph source can be added later behind the same storage. **Help me plan my week** now plans around booked meetings. Builds on the earlier review-evidence branches.

## Problem
| Symptom | Root cause |
|---------|------------|
| Meeting load and training sessions are missing from status updates and review evidence; people copy them from Outlook by hand. | The Docket had no calendar data. A live Outlook connection needs an Azure AD app registration and IT approval. |

## Changes
### Server
- `server/lib/icsCalendar.mjs` (new): iCalendar reader. Line unfolding, text unescaping, `VALARM` ignored, time zones (IANA, the Windows names Outlook writes, UTC, floating), all-day events, `DURATION`, `RRULE` (DAILY, WEEKLY with BYDAY/WKST, MONTHLY by day, nth or last weekday, YEARLY; INTERVAL, COUNT, UNTIL), `EXDATE`, moved or cancelled occurrences (`RECURRENCE-ID`), "Canceled:" titles. Unsupported rules and unknown zones are counted, not fatal.
- `server/lib/personalCalendar.mjs` (new): calendars and meetings in the personal database; window 400 days back to 90 ahead; re-import replaces a calendar's meetings and keeps "logged" marks; link fetch (https or webcal only, no credentials in the URL, 20 s timeout, 10 MB cap; the link is never returned in full); meeting summaries for End of day and Week in review; log a meeting as hours (categories measured in hours only, once per meeting).
- `server/db/todoDatabase.mjs`: `calendar_sources`, `calendar_events`.
- `server/routes/calendarRoutes.mjs` (new): `/api/tracker/calendar/*` (sources, import with the raw `text/calendar` body up to 10 MB, link add/refresh/remove, events by date range, log to tracker).
- `server/lib/workActivity.mjs`, `server/lib/weekReview.mjs`, `server/routes/reviewRoutes.mjs`: meeting lines in Week in review and End of day.
- `server/routes/mcpRoutes.mjs`, `mcp/docket-mcp.mjs`: `get_my_meetings` (read only, 31 days max).
- `server/lib/weekPlanContext.mjs`, `server/routes/reportRoutes.mjs`, `server/lib/aiInstructions.mjs`: **Help me plan my week** gets each planned day's booked meetings and plans around them.
- `server/jiraProxy.mjs`: registers the calendar routes.

### UI
- `src/Pages/components/calendar/CalendarPanel.jsx` (new) in `src/Pages/MyTracker.jsx`: import file, add link, refresh, remove, how-to for each calendar app, recent meetings (7/14/30 days, search), **Log to tracker**.
- `src/Pages/components/calendar/TodayMeetings.jsx` (new) in `src/Pages/WorkWeekTasks.jsx`: hidden until a calendar exists; Now and Next badges; refreshes every minute.
- `calendarFormat.js`, `calendar.css` (new); `src/services/jiraClient.js` calendar calls.

### Docs
- `docs/user/my-tracker.md` (Calendar), `docs/user/task-management.md` (Today's meetings, End of day), `docs/user/faq-and-data.md`, `docs/user/connect-ai-tool.md`.

## Test plan
- [x] `node --test tests/icsCalendar.test.mjs tests/personalCalendar.test.mjs tests/docketMcp.test.mjs tests/weekInReview.test.mjs`
- [x] `npm test`: only the 4 known `tests/combinedWorkReportsClient.test.mjs` failures from `pilot`.
- [x] `npm run build`
- [x] Imported a sample calendar through the API; My Tracker > Calendar and Today's meetings rendered in a browser.
- [ ] Import a real Outlook for Windows export (File > Save Calendar) and check repeating meetings and times against Outlook.
- [ ] On Windows and macOS, log a past training session to Training and check the hours.
- [ ] If publishing is allowed, add an Outlook on the web ICS link and Refresh.

## Files touched
| Area | Path |
|------|------|
| Server | `server/lib/weekPlanContext.mjs`, `server/routes/reportRoutes.mjs`, `server/lib/aiInstructions.mjs`, `server/lib/icsCalendar.mjs`, `server/lib/personalCalendar.mjs`, `server/routes/calendarRoutes.mjs`, `server/db/todoDatabase.mjs`, `server/lib/workActivity.mjs`, `server/lib/weekReview.mjs`, `server/routes/reviewRoutes.mjs`, `server/routes/mcpRoutes.mjs`, `server/jiraProxy.mjs` |
| MCP | `mcp/docket-mcp.mjs` |
| UI | `src/Pages/components/calendar/*`, `src/Pages/MyTracker.jsx`, `src/Pages/WorkWeekTasks.jsx`, `src/services/jiraClient.js` |
| Tests | `tests/icsCalendar.test.mjs`, `tests/personalCalendar.test.mjs`, `tests/docketMcp.test.mjs`, `tests/weekPlanContext.test.mjs` |
| Docs | `docs/user/my-tracker.md`, `docs/user/task-management.md`, `docs/user/faq-and-data.md`, `docs/user/connect-ai-tool.md`, `docs/user/week-plan.md`, `docs/PR_WriteUps/PR_CALENDAR_ICS.md` |
