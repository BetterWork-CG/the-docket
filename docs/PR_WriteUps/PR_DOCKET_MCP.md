# PR: The Docket MCP server (Connect an AI tool)

## Summary
Adds an MCP server so AI tools on the user's computer (Claude Desktop, Claude Code, VS Code Copilot, Cursor) can read their open Jira work, goals and week from The Docket, and add To-Dos, My Tracker time and praise. Task updates from an AI tool are **queued for review only**: they land in **Updates to review** and are posted to Jira only when the user clicks **Post to Jira**. There is no tool or endpoint that lets an AI tool post. Builds on the earlier review-evidence branches (task updates queue).

## Problem
| Symptom | Root cause |
|---------|------------|
| People ask an AI assistant to write a Jira update, then copy it into Jira by hand, or let it post straight to Jira unreviewed. | The Docket had no way for an AI tool to hand work to it. |
| Logging training time or praise means switching to The Docket. | Same. |

## Changes
### MCP server
- `mcp/docket-mcp.mjs` (new): stdio MCP server (`@modelcontextprotocol/sdk`, `zod`). Tools: `get_my_work`, `get_issue`, `queue_task_update`, `add_todo`, `log_tracker_entry`, `log_praise`, `get_my_goals`, `get_week_activity`. Reads `DOCKET_MCP_KEY` and `DOCKET_API_URL` (localhost only). Site-scoped calls read the active site from `/api/health`, like the app. `npm run mcp` starts it.

### Server
- `server/lib/mcpAccess.mjs` (new): create, rotate, revoke and verify the access key (only a SHA-256 hash is stored, in the personal database); activity log (last 200 calls).
- `server/db/todoDatabase.mjs`: `mcp_activity` table.
- `server/routes/mcpRoutes.mjs` (new): `/api/mcp/*` endpoints behind the `X-Docket-Mcp-Key` header; any request with an `Origin` header is refused; the key is checked before a site lease is taken. Jira access is read-only (`GET` issue, comments, search). Settings endpoints `GET /api/tracker/mcp`, `POST|DELETE /api/tracker/mcp/key`.
- `server/lib/weekReview.mjs` (new): Week in review assembly shared by `reviewRoutes.mjs` and the MCP endpoint (moved, not changed).
- `server/jiraProxy.mjs`: registers the MCP routes.

### UI
- `src/Pages/Settings/components/ConnectAiToolSection.jsx`, `connectAiTool.css`, `mcpConfig.js` (new): turn on/off, create a key (shown once), copy-ready setup for Claude Code, Claude Desktop, VS Code and Cursor (Windows paths are escaped), and recent AI tool activity.
- `src/services/jiraClient.js`: `fetchMcpStatus`, `createMcpKey`, `revokeMcpKey`.

### Docs
- `docs/user/connect-ai-tool.md` (new), links from `docs/END_USER_GUIDE.md` and `docs/user/task-management.md`.

### Dependencies
- `@modelcontextprotocol/sdk` and `zod` (runtime, used only by `mcp/docket-mcp.mjs`).

## Test plan
- [x] `node --test tests/docketMcp.test.mjs tests/mcpConfig.test.mjs`: key hashing and rotation; 401 without a key, 403 with an `Origin`; no site lease for unauthenticated calls; `queue_task_update` queues a pending, redacted draft and never writes to Jira; to-dos, tracker entries and praise by name; the MCP tool list has no post/comment/transition tool; client refuses non-localhost URLs.
- [x] `npm test`: only the 4 known `tests/combinedWorkReportsClient.test.mjs` failures from `pilot`.
- [x] `npm run build`
- [x] End to end: started the API, created a key, spawned `mcp/docket-mcp.mjs` over stdio from an MCP client, called `get_my_goals`, `add_todo`, `log_tracker_entry`, `log_praise`; calls appeared under Recent AI tool activity.
- [ ] On a real Jira site: from Claude Code, ask "what's on my plate", then queue an update and post it from Updates to review.
- [ ] Windows: set up Claude Desktop with the copied config and check the path works.

## Files touched
| Area | Path |
|------|------|
| MCP | `mcp/docket-mcp.mjs`, `package.json`, `package-lock.json` |
| Server | `server/lib/mcpAccess.mjs`, `server/lib/weekReview.mjs`, `server/routes/mcpRoutes.mjs`, `server/routes/reviewRoutes.mjs`, `server/db/todoDatabase.mjs`, `server/jiraProxy.mjs` |
| UI | `src/Pages/Settings/components/ConnectAiToolSection.jsx`, `connectAiTool.css`, `mcpConfig.js`, `src/Pages/Settings/index.jsx`, `src/services/jiraClient.js` |
| Tests | `tests/docketMcp.test.mjs`, `tests/mcpConfig.test.mjs` |
| Docs | `docs/user/connect-ai-tool.md`, `docs/END_USER_GUIDE.md`, `docs/user/task-management.md`, `docs/PR_WriteUps/PR_DOCKET_MCP.md` |
