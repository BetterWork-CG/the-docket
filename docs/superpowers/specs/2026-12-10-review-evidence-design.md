# Review evidence features — design

Date: 2026-12-10 · Status: approved by G 2026-12-10 (answers below)

Goal: help each user collect, in one app, the evidence that feeds their 1:1s and PWB reviews (praise, weekly progress, goals) and write Jira task updates without leaving The Docket.

Out of scope (G, 2026-12-10): recording work time in Jira, Confluence.

All new personal data goes in the existing site-independent personal database (`personal-todos.sqlite`, next to To-Dos and tracker tables). Nothing is shared with the team database. Anything sent to the AI provider is opt-in per action, like **Include My Tracker** today.

---

## 1. Quick log for praise and feedback (My Tracker)

**What the user sees.** A **+ Quick log** button at the top of My Tracker opens a small form:

| Field | Notes |
|---|---|
| Type | Praise email, Chat / Teams message, Feedback, Recognition award, Other. Users can add their own types (the default list is editable, so an org can add its own award name). |
| Date received | Required. Defaults to today; the user changes it for older items. |
| From | Optional, free text (name or team). |
| What was said | The quote or a short summary. Paste is fine. |
| Link | Optional: an email/Teams link or a Jira key (shown as a chip linking to the issue). |
| Goal | Optional: tag one of the user's goals (section 3). |

A **Praise & feedback** card on My Tracker lists entries newest first by date received, with filters by type, goal and date range, and edit/delete. The count for the current goal period shows on the card header ("7 this year").

**Data.** New table `praise_entries` (id, received_date, type, from_name, text, link, goal_id nullable, created_at, updated_at) and `praise_types` (id, name, sort_order, archived). Kept separate from `tracker_entries` because those require a positive amount and a unit.

**Where it is used.**
- 1:1 Prep and PWB Review: the existing **Include My Tracker** checkbox also sends praise received in the report window (by date received). The prompt asks the AI to quote it as supporting evidence and never invent any.
- Excel export gets a third sheet, **Praise & feedback**.
- **Add to chat** includes it.

Effort: small (about 1 to 2 days).

---

## 2. Week in review (on click)

**What the user sees.** A **Week in review** button on My Tracker (and in the report menu). The user picks a week (this week by default, or any earlier week) and clicks **Build**. Nothing runs on a schedule.

The review is assembled from data The Docket can already read:
- Jira issues the user resolved that week, and issues they moved to Ready for Verification.
- Jira issues they commented on or updated (from the activity already used for **Mentions of me** and the results table).
- To-Dos completed that week.
- Tracker entries (training, time off, custom items) and praise received that week.
- Goal tags from sections 1 and 3, grouped by goal where present.

Output is a plain Markdown summary with no AI by default. An optional **Polish with AI** button rewrites it using the existing report writing-style rules (sends the week's data to the AI provider, so it is a separate click).

The user can edit the text, then **Save**. Saved weeks go to Past Reports under a new type `week_in_review`, keyed by week start date (saving the same week again replaces it after a confirm).

**Where it is used.** PWB Review and 1:1 Prep get a checkbox **Include saved weeks in review**. When ticked, saved weeks inside the report window are sent instead of (or as well as) the live Jira snapshot. This keeps work from earlier in the year that a live JQL may no longer return (reassigned issues, closed epics).

Effort: medium (about 3 to 4 days).

---

## 3. Goals with criteria, shared with the reports

Today the 1:1 Prep / PWB Review panel has a free-text **Your goals** box saved per Jira site (`work_week_report_user_goals`). This replaces it with structured goals that live in one place.

**What the user sees.**
- A **My goals** card on My Tracker with an **Edit goals** button.
- Edit goals opens a guided editor that prompts for each goal:
  - **Goal** (for example "Lead the migration of X to Y").
  - **How it will be measured / success criteria** (one or more lines).
  - **Period** (start and end dates; defaults to the current review year).
  - **Category** (optional: for example delivery, growth, teamwork, or a company value).
  - Optional links to tracker items (so "40 training hours" shows that item's progress) and Jira epics or issues.
- If the user has no goals yet, the editor opens with short prompts and an example, and offers to import the text from the old **Your goals** box as a first goal.
- In the report panel, the free-text box becomes a read-only list of the user's goals with checkboxes (all ticked by default) and an **Edit goals** link that opens the same editor. Company/team goals stay as they are.
- Each goal card shows its evidence so far: praise tagged to it, linked tracker progress, linked Jira issues resolved, and saved weeks that mention it.

**Data.** New tables `personal_goals` (id, title, criteria, category, period_start, period_end, archived, sort_order, timestamps) and `personal_goal_links` (goal_id, link_type `tracker_category` | `jira_issue` | `jira_epic`, ref). Goals are site-independent, so they survive switching Jira sites.

**Reports.** The PWB Review prompt receives goals with their criteria and evidence, and is asked to write one section per goal ("Goal, evidence, result against criteria"), then the rest of the report as today.

Effort: medium (about 3 to 4 days).

---

## 4. End-of-day draft (optional click)

**What the user sees.** An **End of day** button on Task Management (in the header next to Help me plan my week). Clicking it builds:

- **Done today**: issues resolved or moved forward today, To-Dos completed today, notes pushed to Jira today.
- **In progress / next**: open issues the user touched today, and To-Dos due tomorrow.
- **Blockers**: issues flagged Blocked or with a blocker link (if any).

Shown as editable text with **Copy** (for Teams or email) and **Save to week**, which stores it so Week in review can use it. No AI by default; **Polish with AI** is a separate click. Nothing is posted anywhere automatically.

Effort: small (about 1 to 2 days), and it reuses most of the Week in review builder.

---

## 5. Calendar integration

| Option | How | Pros | Cons |
|---|---|---|---|
| A. Import an .ics file | User exports their calendar from Outlook (or any app) and imports it, or points to a published .ics link. | No IT approval. Works on Windows and macOS. | Manual refresh unless a published link is allowed. |
| B. Microsoft Graph | Sign in with Microsoft; read the user's calendar (`Calendars.Read`). | Live, automatic. | Needs an Azure AD app registration and IT approval (noted earlier as pending). |

Features on top of either option: today's meetings next to tasks on Task Management, meeting time per day in End of day and Week in review, and one-click "log this as training" for a training session into My Tracker.

Recommendation: build A first behind a small `calendarSource` interface, so B can be added later without changing the features.

Effort: A medium (about 3 days); B large and depends on approval.

---

## 6. Help writing Jira task updates from code and AI tools

Goal: turn what the user did in their code tools into a short update posted as a Jira note on the right issue, using the existing note-push flow (`jiraNoteComment`). The user always reviews before posting.

| Option | How | Effort |
|---|---|---|
| A. Paste and draft | On an issue row, **Draft update** opens a box. Paste a commit list, MR/PR description or an AI chat summary; The Docket drafts a short Jira update in the team's comment style; edit, then post as a note. | Small (1 to 2 days). Works with any tool. |
| B. Local git repos | User adds local repo folders in Settings. For an issue, The Docket reads `git log` for commits and branches mentioning the issue key and drafts the update. No tokens needed, works with GitHub and GitLab alike. | Medium (2 to 3 days). |
| C. GitHub / GitLab API | Personal token per user; fetch merged MRs/PRs and reviews mentioning the key. Also feeds Week in review as code evidence. | Medium to large (4 to 5 days for both hosts). |
| D. The Docket MCP server | See section 7. | Medium. |

Recommendation: A, then the MCP server (section 7), then B. A works for everyone on day one; the MCP server is the "automagic" path for people already using Claude or Copilot.

---

## 7. The Docket MCP server (added 2026-12-10)

**Why.** Peers already use Claude or Copilot with Atlassian's Rovo MCP to write Jira updates. An earlier look (Nov 2026) found that a Jira MCP *client* adds little to The Docket, since it already has Jira REST access. This is the other direction: The Docket becomes an MCP *server*, so the AI agent in the user's IDE or chat can read and write The Docket's own data (goals, praise, tracker, to-dos, week in review), which Rovo can't see.

**How it runs.** A small stdio MCP server bundled with The Docket. It calls The Docket's local Express API on localhost using a per-user key from Settings, and makes no outside calls itself. Settings gets a **Connect an AI tool** page with copy-paste config for Claude (Desktop and Code), VS Code Copilot agent mode and Cursor, plus **Revoke key**. Works on macOS and Windows.

**Tools (first set).**

| Tool | Does | Changes Jira? |
|---|---|---|
| `get_my_work` | Open and recently updated issues, due dates, priority, past-due flags. | No |
| `get_issue` | One issue's summary, status and recent notes. | No |
| `queue_task_update` | Agent sends "update for ISSUE-123: ..." written from what it just did in the code. It lands in an **Updates to review** list in The Docket; the user edits and clicks **Post to Jira**. | Only after the user clicks Post |
| `add_todo` | Adds a To-Do (text, due date, priority). | No |
| `log_tracker_entry` | Logs an amount to a tracker item (training, mentoring...). | No |
| `log_praise` | Logs praise or feedback with date received, source and optional goal. | No |
| `get_my_goals` | Goals and criteria, so the agent can tag work to a goal. | No |
| `get_week_activity` | The Week in review data for a given week. | No |

**What "automagic" looks like.**
- At the end of a coding session the agent reads the issue key from the branch name, writes the update from the commits and chat it already has, and queues it. The user approves it in The Docket (or a notification) with one click.
- In any AI chat: "log that Sam thanked me for the release, received today" or "add a to-do to follow up with the vendor Friday".
- The agent can be asked "which of my goals did this week's work support?" using `get_my_goals` and `get_week_activity`.

**Guardrails.** Nothing goes to Jira without the user's click in The Docket. Every MCP write shows in an activity list with undo for local items. Local-only by default (localhost, key required). The agent's own AI provider sees whatever it reads, so this needs the same AI governance review as the rest of the app before peers use it; the tool descriptions should say what data each returns.

**Effort.** Medium: about 4 to 5 days for the server, the review queue and the Settings page. It depends on goals (3) and quick log (1) for those tools, so it comes after them. Updates are always reviewed before posting (G's rule); there is no direct-post option.

---

## 8. AI instructions overhaul: tell the user's story (G asked, 2026-12-10)

G: "improve the instructions across the board to be more comprehensive and relevant to the user or what story they want to tell." Read as the AI instructions in `server/lib/aiInstructions.mjs` (reports, chat, drafts). User docs are updated with each feature.

Today the 1:1 Prep and PWB prompts get a project label, Jira counts, top priorities, a free-text goals box and optional tracker data. They can describe the numbers but not the person's story.

**Changes.**
1. **About me profile** (Settings, site-independent, optional): role, level, team, what I work on, what I'm growing toward. Added to every personal prompt (1:1, PWB, status, week in review, end of day, Jira update drafts) so wording fits the person.
2. **"What story do you want to tell?"** box on every personal report, with example chips: "Ready for the next level", "Cross-team impact", "Explain a tough quarter", "Growth in a new skill", "Steady delivery". The prompt uses it to pick and order evidence, never to invent any.
3. **Audience and length** choices: manager 1:1, skip-level, formal PWB form, short Teams post; short / standard / detailed.
4. **Richer evidence** in the prompt: resolved issues with summaries and epics, goals with criteria (section 3), praise with dates (section 1), saved weeks (section 2), tracker progress. Each item carries a reference so the report can cite it (issue key or date).
5. **Goal-by-goal structure** for PWB: for each goal, what was done, the evidence, and the result against its criteria, then overall impact and what's next.
6. **Evidence gaps** section (only in the user's draft, not meant for submission): goals with little or no evidence, and a suggestion of what to log, so the user can fill gaps before the review.
7. **Consistent rules** shared across prompts: first person where it's the user's own writing, the existing grounding and style rules, cite dates and keys, no invented praise or metrics.
8. Prompt tests: fixtures for a few personas and stories, checking the prompt includes profile, story and evidence, and stays within the grounding rules.

Effort: medium (about 3 to 4 days), done alongside goals and quick log since it reads their data.

---

## Suggested build order

1. Goals editor (3) and About me profile (8.1), because everything else tags into them.
2. Quick log (1).
3. AI instructions overhaul (8) for 1:1 and PWB.
4. Week in review (2), then End of day (4) reusing its builder.
5. Code updates option A (6), then the MCP server (7), then local git (6B).
6. Calendar option A (5).

Each step is its own PR into `pilot` with a write-up in `docs/PR_WriteUps/`, user docs updated in `docs/user/`.

## Decisions (G, 2026-12-10)

1. Calendar: .ics import first (5A).
2. Code updates: paste-and-draft (6A), then the MCP server (7).
3. Default praise type "Recognition award" (public repo); users rename or add their own.
4. Week in review and End of day: no AI by default, separate **Polish with AI** click.
5. Agent updates: always review before posting. The MCP never posts to Jira directly; there is no direct-post option.
