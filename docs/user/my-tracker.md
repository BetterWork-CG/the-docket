# My Tracker

My Tracker is your personal logbook for things that are not Jira work: your review goals, training hours, time off, and anything else you want to track for your own records. It also holds your full To-Do list. Everything on this page is stored only on your computer and stays the same whichever Jira site is active.

## My goals

**Add my goals** (or **Edit goals** once you have some) opens a short guided editor in two steps:

1. **About you**: your role, level, team, what you work on and what you're growing toward. All optional. The 1:1 Prep and PWB Review reports use this to pitch the writing at your role and to connect your work to where you're headed. It is context only; the reports never treat it as an accomplishment.
2. **Your goals**: the goals you'll be reviewed on, usually the ones in your PWB. For each goal:
   - **Goal**: one line, for example "Lead the move of our build pipeline to the new platform".
   - **How will you know it's met?**: one success criterion per line. Good criteria are things someone could check, such as "runbooks for all 5 services published" or "40 training hours by December".
   - **Type** (optional): Delivery, Growth, Leadership, Teamwork, Customer, Quality or Other.
   - **From / To**: the goal's period. New goals default to the current calendar year.
   - **Related Jira issues or epics** (optional): issue keys separated by commas.
   - **Counts toward it** (optional): tick My Tracker items that measure this goal, such as Training for a certification goal.

Each goal shows as a card with its criteria, period and links. **Remove this goal** in the editor deletes it when you save.

If you had typed goals into the report panel's **Your goals** box before, the editor offers to use them as a starting point, one goal per line. When you save, that box is cleared so the same goals aren't sent twice.

## Praise & feedback

**+ Quick log** at the top of My Tracker records praise or feedback the moment you get it:

- **Type**: Praise email, Chat or Teams message, Feedback, Recognition award or Other. Pick **+ New type…** to add your own, such as your company's award name.
- **Date received**: required, today by default. Change it when you log something older.
- **From** (optional): a name, role or team.
- **What was said**: paste the message or summarize it.
- **Link** (optional): a web address for the email or message, or a Jira issue key.
- **Goal it supports** (optional): one of [your goals](#my-goals).

The **Praise & feedback** section lists everything newest first, with filters for type, goal and dates, and **Edit** and **Delete** on each item. The header shows how many you've logged this year.

Praise is included in **Add to chat** (this calendar year), gets its own **Praise & feedback** sheet in **Export to Excel** (untick it in the export dialog to leave it out), and is sent with 1:1 Prep and PWB Review when you tick **Include My Tracker**: the report quotes it with who it was from and when, and never adds praise that isn't logged.

## Week in review

**Week in review** at the top of My Tracker builds a summary of any week (Monday to Sunday) when you click **Build**. Nothing runs on a schedule. It pulls:

- Jira issues assigned to you that you resolved that week, moved to a new status, or updated and commented on (with your own comments from that week).
- To-Dos you completed, tracked time, praise received and any [End of day](task-management.md#end-of-day) notes you saved that week.
- Meeting time from your [imported calendar](#calendar): total hours, hours per day, repeating meetings grouped (for example "Team standup ×5") and one-off meetings listed.
- Work linked to [one of your goals](#my-goals) is grouped under that goal.
- Anything currently blocked or flagged.

The draft is plain text with no AI. Edit it freely, then:

- **Polish with AI** tidies it into a short summary. It sends the draft to your AI provider; **Undo polish** brings your version back.
- **Copy** puts it on the clipboard.
- **Save to Past Reports** stores it as "Week of <date>". Saving the same week again replaces the earlier version after you confirm.

1:1 Prep and PWB Review have **Include my saved Week in review notes for this period** (on by default), so work from earlier in the year still counts even if a live Jira query no longer finds it.

## Calendar

**📅 Calendar** brings in your meetings from an .ics calendar file or a published calendar link. Nothing is read from your mail account, and nothing leaves this computer. With a calendar imported:

- Task Management shows **Today's meetings**.
- [End of day](task-management.md#end-of-day) and [Week in review](#week-in-review) count your meeting time.
- **Log to tracker** on a past meeting adds its length as hours to a My Tracker category, for example a training session to Training. Each meeting can be logged once.
- An AI tool you [connected to The Docket](connect-ai-tool.md) can read your meetings.

To import:

- **Import .ics file**: export your calendar and pick the file. In Outlook for Windows (classic): Calendar, then File → Save Calendar → More Options, choose a date range (for example the last 12 months) and Full details. In Apple Calendar: File → Export → Export. In Google Calendar: Settings → Import & export → Export. To update it later, export again and use **Import file again**; that calendar's meetings are replaced.
- **Add a calendar link**: paste an https:// or webcal:// ICS link, such as one from Outlook on the web (Settings → Calendar → Shared calendars → Publish a calendar) if your organization allows publishing. Click **Refresh** to update it. A published link is private, so after you add it The Docket shows only its site name.

The Docket keeps meetings from about 13 months back to 3 months ahead. Repeating meetings, moved or cancelled single meetings, all-day events and Outlook time zones are supported. Meetings marked as free (for example focus time) and all-day events are listed but not counted as meeting time.

![My Tracker with three tracked items and the To-Do list](../images/screen-my-tracker.png)
*Synthetic data: Training and Mentoring are behind an even pace, Time off is within its allowance.*

## Tracking

Each tracked item has its own card showing how far you are toward its goal.

- **Training** and **Time off** are there to start with. They have no goal amounts until you set them with **Edit**.
- **+ Track something new** adds your own item. Give it a name (for example "Certification study" or "Mentoring"), a unit (hours by default, or anything else such as "sessions"), and optionally a goal:
  - **Reach at least**: a minimum you need to hit, such as 40 training hours a year.
  - **Stay under**: an allowance not to go over, such as 120 hours of time off.
  - The goal has a start and end date, so it can cover a calendar year, a fiscal year, a quarter or any other period.
- **Logging an entry:** use the row at the top: date (today by default), category, amount (decimals such as 1.5 are fine) and an optional note such as the course name. Pick **+ New category…** in the category list to create an item while logging.
- Entries are listed under each card, newest first, and can be edited or deleted.

### What the status means

"On pace" compares your total with where you would be if you spread the goal evenly across its period. The thin dark line on the progress bar marks that point for today.

| Goal | Status |
|---|---|
| Reach at least | **On track** (at or ahead of an even pace), **Behind pace by N**, **Met**, or **Missed by N** once the period has ended |
| Stay under | **Within allowance, N left**, **Using it faster than an even pace** (still under the limit, but ahead of an even rate), or **Over limit by N** |
| Before the period starts | **Not started** |

When a goal period ends, the card shows the final result and offers **Set the next period**. Nothing rolls over on its own, and old entries are kept.

**Archive** hides an item that has entries without deleting them. Tick **Show archived** to see and restore archived items. An item with no entries is removed instead.

## Add to chat and Excel export

- **Add to chat** gives the Chat page a summary of each item (goal, progress, status) and its entries in the current goal period, or the last 90 days for items without a goal. You can then ask Chat questions such as "draft my training summary for this quarter".
- **Export to Excel** downloads a workbook for the date range and items you choose. The **Summary** sheet has one row per item with its goal, period, total in the range, goal-period progress and status. The **Entries** sheet lists every entry with date, item, amount, unit and note, ready to filter.

## In reports

The **1:1 Prep** and **PWB Review** reports in My Metrics list your saved goals with a checkbox each (all ticked by default) and an **Edit goals** link that opens the same editor. Ticked goals, with their success criteria, are sent with the report, and the report says what the data shows against each goal, including "No evidence in this snapshot" when there is none. Your **About you** details are sent with these two reports once you've saved any. The free-text box below the goals becomes **Other goals or notes for this report** for anything else you want covered.

The same reports have an **Include My Tracker** checkbox. It also sends the praise and feedback you received in the report's period. It is off by default. When you tick it, your goal progress and the entries from the report's period (the last 14 days for 1:1 Prep; the last quarter, six months or year for PWB Review) are sent to your AI provider with the rest of the report. Goals linked to tracked items also show that item's progress when this box is ticked.

## To-Dos

My Tracker shows every to-do. The **On Task Mgmt** checkbox on each to-do controls whether it also appears on the Task Management page, and the checkbox above the list shows or clears all of them at once. New to-dos are shown on Task Management by default. You can still add and edit to-dos from Task Management as before.

## On Task Management

Under the date on Task Management, a single line summarizes items that have goals, for example `Training 12 of 40 h, behind pace · Time off 56 of 120 h`. Select **My Tracker** in that line to open this page.
