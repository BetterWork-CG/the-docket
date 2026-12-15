# Task Management — daily driver

[← User Guide index](../END_USER_GUIDE.md)

This is the main screen for managing your open work.

![Task Management: joke ticker, Mentions of me, To Do list and calendar](../images/screen-task-management.png)
*Synthetic Jira data. See the [gallery](../GALLERY.md) for the dark and color-blind-friendly versions.*

From top to bottom:

```
┌────────────────────────────────────────────┐
│  Header options ▾                          │
│  Joke ticker · due dates · Mentions of me  │
├────────────────────────────────────────────┤
│  Today · My Tracker line                   │
│  To Do · calendar · Help me plan my week   │
├────────────────────────────────────────────┤
│  🗂️ The Docket  [collapsible]              │
│    Create Issue · JQL slots + Run JQL      │
├────────────────────────────────────────────┤
│  📊 My Metrics  [collapsible]              │
│    Per-query summary, Project Report,      │
│    My Flow report (Report · Suggestions)   │
├────────────────────────────────────────────┤
│  Results table (one tab per JQL slot,      │
│  plus Combined Open Work)                  │
└────────────────────────────────────────────┘
```


## Header

- **Header banners** (optional) — at the top of Task Management, toggle **Joke ticker** and/or **My upcoming due dates**. The joke ticker sits above the other banners and shows clean dad jokes from [icanhazdadjoke](https://icanhazdadjoke.com), with puns from [JokeAPI](https://v2.jokeapi.dev) (safe mode) as a backup. A kid-friendly filter skips any joke about gender roles, sexuality, race or nationality, religion, politics, disability, mental health, age, looks, money, swearing, bathroom humor, illness or disease, alcohol or violence, or family hardship such as abandonment, divorce, spouse jokes or dying. It falls back to a few built-in jokes when you are offline. The due-date banner lists **only your** assigned issues (matched by your Jira display name) from the latest Metrics snapshot's upcoming due-date window. Refresh Metrics after changing due-date filters or if the banner is empty when you expect tasks. Same toggles in **Settings → Work Week header**.
- **Mentions of me** (on by default) — a call-out banner listing Jira comments and issue descriptions where someone else @-tagged you, newest first. Each row shows the issue key (opens it in Task Management), the summary, who tagged you and when, and a short snippet. The **N new** badge counts mentions you have not marked seen; the count also shows next to **Mentions of me** in **Header options**, and the banner is tinted while anything is new. Click the banner title to collapse or expand it.
  - **Seen** hides a mention; **Mark all seen** clears the list. Tick **Show seen** to bring seen items back (they show faded, with **Mark new**). A new comment that tags you on the same issue appears as new again, and so does a description that is edited.
  - It looks back **14 days** by default; change it to 7, 14, 30 or 90 days in **Settings → Work Week header**. Issues that are Done, and mentions you wrote yourself, are left out. It checks again every 15 minutes while the page is open, or press **Refresh**.
  - Seen marks are saved in the local database for the current Jira site, so each saved site keeps its own list.
- **Header options** — the menu at the top right of the header turns each banner on or off. Its last item, **Edit header settings…**, opens **Settings → Work Week header** with that section expanded.

  ![Header options menu](../images/screen-header-options.png)
- **Date & calendar** — shows today; useful when planning.
- **To Do** — supports up to 15 active to-dos. Each to-do has a text field, a priority (P1–P5), a due date, and a done checkbox. Active to-dos are sorted automatically by priority then due date — changing a priority immediately re-orders the list. A **Clear completed** button appears below the list whenever any to-dos are checked done; clicking it removes all completed items at once. To-dos are saved to your local database and are never sent to Jira. Only to-dos marked to show on Task Management appear here; [My Tracker](my-tracker.md#to-dos) shows all of them and lets you choose, and a note under the list says how many are only on My Tracker.
- **My Tracker line** — under the date, one line sums up your tracked items that have goals (for example training hours against a yearly target). Select **My Tracker** to open the page.
- **Hide calendar & to do / Show calendar & to do** — click the link under the date to collapse or expand the calendar, to do, and week-plan panel together; that state is remembered too.


## The Docket card

1. **JQL count** — choose 1–10 query slots (only fill the ones you need). Each has a label (your name for it) and a JQL box. New setups start with two:
   - **My Open Issues** — `assignee = currentUser() AND statusCategory != Done`
   - **My Issues This Year** — issues assigned to you that changed this calendar year, plus issues you held at any point this year that are now assigned to someone else (`assignee WAS currentUser() DURING (startOfYear(), now())`).
2. **Max results** — first page size per query. The app can load **all** matching issues (up to a safe cap) — see Results table below.
3. **Notes on run** — choose how row notes are filled when you **Run JQL** or refresh:
   - **Keep local notes** (default) — notes come from your local database for issues in the result set.
   - **Pull most recent Jira comment** — overwrites each row's **Notes** text with that issue's latest Jira comment. Attached files are not changed. Use **Clear** to reset to **Keep local notes**.
4. **Run JQL** — loads fresh results from Jira, merges local (or shared-program) priorities, and saves results locally. Shortcut: **Ctrl+Enter** (Windows/Linux) or **⌘+Enter** (Mac).
5. **Reset Saved Queries** — puts the JQL text and labels back to the two defaults above and clears the cached table. Does *not* delete your notes, priorities, or reminders in the local database.
6. **Create Issue** — opens a modal to create a new Jira issue in your Jira project. See [Create Issue](create-issue.md#create-issue) below for parent selection and issue rules. In short: pick a preset or parent, enter a title, then click **✦ AI Draft** (blue button next to the Description label) to generate a description and, for Stories, a suggested sub-task list:
   - **Story**: AI rewrites the title into Job Story format ("When… I want… so I can…") if it isn't already, and generates a description that expands on the situation, motivation, and desired outcome. 2–5 suggested sub-tasks appear as editable checkboxes; uncheck any you don't want before clicking Create.
   - **Bug**: AI generates a structured description covering what is broken, steps to reproduce, expected vs actual, environment, and any known workaround. A suggested priority (Low / Medium / High / Critical) appears based on project severity definitions.
   - **Task**: AI generates a plain description.
   - **Titles under a bracketed parent**: when the parent's title starts with a label such as `[Project Name - Area]`, new titles are formatted `[Project Name - Area] short ask`. The short ask is a few words (under 12), not the full job story — the job story stays in the description.
   - **Possible existing issues**: before **Create** or **✦ AI Draft** does anything, the app looks for open issues that may already cover the same work. See [Possible existing issues](create-issue.md#create-issue).
   - The **Create** button label updates to show "Create + N subtasks" when Story sub-tasks are selected. Sub-tasks are created as **Task** type with the new story as parent (linked in the Task → Story → Epic chain); the success message lists each with its issue key and a link to open the new issue in Jira.


## My Metrics

Appears after you Run JQL and get results. Shows:
- Issue count chips (total, open, overdue, in progress) per query
- A collapsed **Flow report** section for your own issues (throughput, lead and cycle time, aging and stalled work), whose **Suggestions** tab also lists ready-made JQL for The Docket card. See [Flow Report and Plan health](flow-report.md)
- A **📄 Project Report** section inside each query — click to expand, choose a **report scope**, a **report type**, then **Generate Report**:
  - **Report scope** — what data the report is built from: **Current query results** (this slot, as loaded), **All my assigned work** (past 3/6/12 months — includes an issue if it had a status change, a reassignment, a note added in this app, or a comment added directly in Jira within that window; not just any Jira field update, and not limited to activity made through this app), or any other configured query slot on this page. Choosing a scope other than "Current query results" runs its own fresh Jira search rather than reusing what's already loaded.
  - **Status Report** *(default)* — AI-written summary *from your perspective as the assignee*: how the project is tracking, what needs attention, next steps. Reads the scope's label and JQL to frame the report correctly — a closed-work scope gets a completed-work recap instead of being asked about "what needs attention"
  - **1:1 Prep** — talking points for discussing your work with management (direct, skip-level, or otherwise) in a weekly or biweekly 1:1: workload, consistency, completion rate, potential blockers, and items to discuss now vs. coming up. Upward-facing, not a personal daily-standup recap
  - **PWB Review** — first-person self-assessment prose for a quarterly, mid-year, or yearly PWB review (choose the period once selected)
  - For 1:1 Prep and PWB Review, tick which of your [saved goals](my-tracker.md#my-goals) to include (**Edit goals** opens the goals editor), and optionally add other goals or notes and your **company/team goals** — the report will note where your work supports them, and honestly flag anything that seems disconnected. All three report types can reference your organization's cultural behaviors where the work genuinely demonstrates one, never as a forced checklist. Goals you enter are saved automatically (on this machine) so you don't have to retype them next time — each field shows a **Clear** button once it has text, for removing a saved value. Tick **Include My Tracker** to add your [tracked hours and goals](my-tracker.md#in-reports) for the report's period; it is off by default because it sends those records to your AI provider.
  - **What story do you want to tell?** (1:1 Prep and PWB Review): a sentence on the angle you want, such as "I'm ready for the next level" or "explain a tough quarter". The idea buttons above the box add a starting sentence. The report uses it to choose and frame evidence, never to invent any. Also choose **Length** (short, standard or detailed) and, for 1:1 Prep, whether you're **meeting with** your manager or a skip-level leader.
  - **List evidence gaps at the end** (on by default): adds a short list, for you only, of goals or parts of your story the data doesn't support yet, with a suggestion of what to log or link. Remove it before sharing the report.
  - Both reports now list the issues you resolved in the period (newest first, with their parent), so accomplishments are named with issue keys and dates. With saved goals, PWB Review is written goal by goal.
  - **Status hygiene check:** all three report types check whether any of your top-priority Backlog items have a Jira comment within the last 14 days — a sign real work is happening even though the status was never updated. When that happens, the report names the item and suggests updating its status, so workload snapshots and self-assessments (this one and future ones) read accurately at a glance.
- **Writing style:** generated reports (Status Report, 1:1 Prep, PWB Review and the Metrics audience reports) follow fixed style rules: exact figures instead of "about 12", no vague verbs such as "worked on", every activity paired with its outcome or current status, no filler phrases, and no details that are not in the data. If a report reads vaguely, the data behind it is probably thin. The writing rules are adapted from the ATS jira-comment standards in the [ATS AI Toolkit](https://github.com/LumenTech-Prod/service-assurance-ip-ats-agents-specs-prompts).
- When a report is showing, use **Clear report** in the report header to remove it from this page only (does not delete copies in **Past Reports**)

> The badge in the **📊 My Metrics** header shows your total open issue count at a glance.


## Results table

![Results table with rows tinted by personal priority](../images/screen-results-table.png)
*Rows collapsed with **Collapse all**. Expand a row (▸) for dates, assignee, notes and attachments.*

Each row is one Jira issue. What you can do per row:

| Action | How |
|--------|-----|
| Change **status** in Jira | Dropdown → **Update Status** |
| Change **assignee** in Jira | Type a **display name, email, or username** in the Assignee box — suggestions appear as you type from Jira user search and assignees already in the table. Press **Enter** or click **Update Assignee** |
| Change **Due date** or **MRD** in Jira | Date picker in the **Dates** column → **Update**. Each field pushes to Jira independently — editing Due date doesn't touch MRD and vice versa. Clear a date and click Update to unset it in Jira |
| Set a **Start date** (local) | Date picker in the **Dates** column, third row — saves automatically, no Update button. Not a Jira field; used for Gantt-chart views. On shared projects linked to a shared program, this syncs the same way priority does — see [Shared projects](shared-projects.md#shared-projects--notes-and-priority-pms-and-managers) below |
| Set personal **priority** (P1–P20) | Priority dropdown — P1 = most urgent, P20 = least. A **Jira** badge means priority was set from the latest comment on **Run JQL** |
| Write a **note** (local) | Click the Notes box — text saves automatically. A formatting bar appears while you edit (always shown in the pop-out): **bold**, *italic*, strikethrough, code, heading, bullet and numbered lists, quote and link. Select text first, or click a button and type. Shortcuts: Cmd/Ctrl+B bold, Cmd/Ctrl+I italic, Cmd/Ctrl+K link. Press Enter in a list to continue it, and Enter on an empty item to end it. Click **?** for a cheat sheet. You never have to type markdown, but you can — it all renders properly once pushed to Jira, not as literal asterisks/hashes |
| **Paste** into a note | Pasting from Word, Outlook or a web page keeps bold, italic, links, lists and headings; scripts, styles and anything unsupported are dropped. Select text and paste a web address to turn the selection into a link. Pasting a screenshot still attaches it as an image |
| **Pop out** the notes box | Click the **⤢** button in the corner of the Notes cell to open a larger editor (720×600, not squeezed into the table cell). Typing there is the same draft as the inline box — either one updates the other live. Close with **Done**, the backdrop, or **Esc** |
| Add **files** to a note | **Add file** button, paste while the notes area is focused (images only), or drag-and-drop onto the notes cell. Up to **5** files per note; **5 MB** each — images (PNG, JPEG, GIF, WebP) plus TXT, PDF, DOC/DOCX, XLSX, and CSV |
| **Keep on this machine** (attachments) | Optional checkbox below the notes box. Off by default — attachments stay until you **Push note** or close/refresh the tab. Turn on to keep draft files on this machine across reloads |
| Push note to Jira as a **comment** | Check the row checkbox → **Push note** (or **Push Selected** for multiple). Sends note text and attachments inline in the Jira comment (same as images for documents); local copies are cleared after a successful push |
| **Attach files** to the Jira issue | Click **Attach files** on an open issue's row (next to **Save to local DB**). Drop or pick screenshots, screen recordings (.mov, .mp4), or documents — up to 10 per upload, 250 MB each by default. The dialog lists what is already on the issue and shows upload progress. Unlike note attachments, these go straight onto the issue's **Attachments**, not into a comment. |
| Filter visible rows | **Filter by key**, **Status**, or **Assignee** above the table; **Clear filters** resets all three |
| Page through results | **First / Prev / Next / Last** below the table (30 rows per page) |
| Load more issues | When the status line shows **Loaded X of Y** and Y is larger than X, click **Load remaining** |

**Load status:** After **Run JQL**, the line above the table shows **Loaded X of Y matched** (how many rows are in the table vs how many Jira matched). If your query returns more than the first batch, click **Load remaining** to fetch the rest (up to a documented safe cap).

**Deep links from Metrics:** Opening Task Management from Metrics (`?key=PROJ-123` or `?assignee=Name`) applies table filters automatically.

- **Issue key** — the app fetches that issue from Jira and opens a green **Drill-down: PROJ-123** tab (first tab), even if the issue also appears in your saved JQL results.
- **Assignee name** — if that person is not already in your saved JQL results, the app runs `assignee = "Name"` in Jira and opens a **Drill-down: Name** tab with their tasks. If their issues are already loaded in a JQL tab, that tab is selected and filtered by assignee instead.

A green banner confirms the active drill-down. Use **Clear filter** to remove the Metrics filter from the URL while keeping any drill-down tabs you opened in this browser session. Use the small **x** on an individual green drill-down tab to remove only that tab.

**Dates column:** One column stacks three date fields per row — **Due** (Jira's standard due date), **MRD** (hover for "Most Recent Done Date," the same field mapping used by Metrics — `customfield_10009` by default), and **Start** (local-only, see the table above). When a row's own Due date is empty, a small hint shows the inherited value used for overdue calculations elsewhere in the app (**My Metrics**, Chat context): the task's own MRD if set, otherwise the first ancestor's MRD found by walking the **parent chain** (for example Story → Epic). Editing Due or MRD here writes directly to Jira; it doesn't change that inheritance behavior for other rows.

**Parent column:** Sits right after **Key** — links to the issue's parent (Story or Epic) when Jira reports one.

On **shared projects**, link a Task Management slot to a **Shared program** (when **Use team DB** is on and PostgreSQL is connected) so priorities sync across machines. Otherwise use local priority + the priority tracker CSV import — see [Shared projects — notes and priority](shared-projects.md#shared-projects--notes-and-priority-pms-and-managers) below.

**Closed/resolved issues are read-only** — you can read them but not edit them.

**Priority colors:** rows glow warmer colors for higher priorities (P1–P3) and cooler/neutral for lower ones. P0 = no color, just unranked. The dark theme uses darker versions of the same colors. With **Color-blind-friendly colors** on (**Settings → Appearance**), priorities use a single orange scale from strong (P1) to pale; the P number in the dropdown always shows the exact value.

---

[← User Guide index](../END_USER_GUIDE.md)

## Today's meetings

**📅 Today's meetings** appears once you import a calendar on [My Tracker](my-tracker.md#calendar). It lists today's meetings with their times, marks the one happening **Now** and the **Next** one, and refreshes every minute. Meetings marked as free are dimmed.

## End of day

**End of day**, under today's date at the top of Task Management, drafts a short update when you click **Build**:

- **Done today**: issues you resolved or moved to a new status today, To-Dos you completed, and issues where you left a comment.
- **Next**: open issues you touched today and To-Dos due by tomorrow.
- **Blockers**: your open issues that are blocked or flagged.
- **Meetings**: how many meetings you had and for how long, if you [imported a calendar](my-tracker.md#calendar).

It's plain text with no AI. **Polish with AI** tidies it (and sends it to your AI provider), **Copy** puts it on the clipboard for Teams or email, and **Save for Week in review** keeps it so that week's [Week in review](my-tracker.md#week-in-review) includes it. Nothing is posted anywhere for you.

## Updates to review

Jira comments drafted for you live on each task's row in the results table. Nothing is posted until you click **Post to Jira** on an update and confirm.

- **Draft update**: expand a row and click **Draft update** (next to **Attach files**). Paste what you did: a list of commits (for example from `git log --oneline`), a pull or merge request description, your notes, or a summary from an AI coding assistant. The Docket reads the issue's summary and status and drafts a short update (what changed, where it stands, what's next). Obvious secrets such as tokens and passwords are removed before the text is sent to your AI provider.
- When updates are waiting, the row shows a small pencil badge with the count next to the issue key, and the expanded row's button reads **N updates to review**. Click either to open them.
- Each update can be edited in place. **Save edits** keeps your changes; **Post to Jira** adds it as a comment on the issue; **Dismiss** removes it.
- A strip above the results table lists every issue with an update waiting, including issues that aren't in your current results.
- Updates sent by an AI tool connected to The Docket appear the same way, labeled with the tool's name, and always wait for your review. See [Connect an AI tool](connect-ai-tool.md).
