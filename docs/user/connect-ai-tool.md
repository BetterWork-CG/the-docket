# Connect an AI tool (The Docket MCP server)

The Docket includes an MCP server, so an AI tool on your computer (Claude Desktop, Claude Code, VS Code with Copilot, Cursor, or any tool that supports MCP) can work with The Docket while you code or chat.

**An AI tool can never post to Jira through The Docket.** When it writes a task update, the update waits on that issue's row in the Task Management results table ([Updates to review](task-management.md#updates-to-review)) until you edit it and click **Post to Jira** yourself.

## What the AI tool can do

| Tool | What it does |
|------|--------------|
| `get_my_work` | Lists your open Jira issues on the active site, soonest due first, with status, priority and past-due flags. |
| `get_issue` | Reads one issue: summary, status, due date, parent, description and the five latest comments. |
| `queue_task_update` | Queues a task update for your review. Nothing is posted. |
| `add_todo` | Adds a To-Do. |
| `log_tracker_entry` | Logs time (for example training hours) in a My Tracker category. |
| `log_praise` | Saves praise or feedback you received, with the date received. |
| `get_my_meetings` | Lists meetings from your [imported calendar](my-tracker.md#calendar) (default: today and the next 6 days). |
| `get_my_goals` | Reads your goals and success criteria, About me, My Tracker categories and praise types. |
| `get_week_activity` | Builds your [Week in review](my-tracker.md#week-in-review) notes. Read only; nothing is saved. |

Things to try once it is connected:

- "What's on my plate this week? Anything past due?"
- "Summarize what I changed in this branch and queue an update on ABC-123."
- "Log 1.5 hours of training today: the security course."
- "How much of this week is already booked with meetings?"
- "Save this thank-you from Pat, received yesterday, under my automation goal."

## Set it up

1. Keep The Docket open. The MCP server talks to The Docket's local API on this computer (`http://127.0.0.1:8787` unless you changed `API_PORT`).
2. Go to **Settings → Connect an AI tool** and click **Turn on and create a key**. Copy the key now: The Docket shows it only once.
3. Pick your AI tool's tab, copy the setup it shows (the key is already filled in) and add it to the tool:
   - **Claude Code**: run the `claude mcp add ...` command in a terminal.
   - **Claude Desktop**: Settings → Developer → Edit config, add the `mcpServers` entry to `claude_desktop_config.json`, then restart Claude Desktop.
   - **VS Code (Copilot)**: add the `servers` entry to `.vscode/mcp.json` in your project, or run **MCP: Open User Configuration** to use it everywhere.
   - **Cursor**: add the `mcpServers` entry to `~/.cursor/mcp.json`.
4. Ask the AI tool something like "What's on my plate?". Each call shows up under **Recent AI tool activity** in Settings.

The MCP server needs Node.js 22 or later and runs from a source checkout of The Docket after `npm install`. You can also start it with `npm run mcp` (with `DOCKET_MCP_KEY` set) to check that it starts.

## Keys and safety

- **Create a new key** replaces the old one. Tools still set up with the old key stop working until you paste the new one.
- **Turn off** deletes the key, so no AI tool can use The Docket until you turn it on again.
- The Docket stores only a hash of the key. Keep the key out of shared repositories: put it in your user-level config rather than a project file you commit.
- The MCP endpoints refuse requests from web pages and only answer on this computer.
- The key controls which AI tools can use The Docket and records what they did. It is not a sandbox: any program running as you on this computer can already read your local files.
- What the AI tool reads (issue text, comments, goals, praise) goes to that tool's AI provider, under that tool's own rules.
