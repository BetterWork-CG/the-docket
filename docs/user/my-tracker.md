# My Tracker

My Tracker is your personal logbook for things that are not Jira work: training hours, time off, and anything else you want to track for your own records. It also holds your full To-Do list. Everything on this page is stored only on your computer and stays the same whichever Jira site is active.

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

The **1:1 Prep** and **PWB Review** reports in My Metrics have an **Include My Tracker** checkbox. It is off by default. When you tick it, your goal progress and the entries from the report's period (the last 14 days for 1:1 Prep; the last quarter, six months or year for PWB Review) are sent to your AI provider with the rest of the report.

## To-Dos

My Tracker shows every to-do. The **On Task Mgmt** checkbox on each to-do controls whether it also appears on the Task Management page, and the checkbox above the list shows or clears all of them at once. New to-dos are shown on Task Management by default. You can still add and edit to-dos from Task Management as before.

## On Task Management

Under the date on Task Management, a single line summarizes items that have goals, for example `Training 12 of 40 h, behind pace · Time off 56 of 120 h`. Select **My Tracker** in that line to open this page.
