# Architecture

[← Developer Guide index](../DEVELOPER_GUIDE.md)

## Stack

| Layer | Technology |
|-------|-----------|
| UI | React 18, Vite 8, React Router 7, Semantic UI React 2 |
| Desktop shell | Electron 43 (local development) |
| Proxy / API | Express 5 (`server/`) |
| Database | better-sqlite3 local stores per scope; optional PostgreSQL via `pg` for shared metadata |
| AI providers | Anthropic, OpenAI, Ollama, or Rovo via `llmClient.mjs` — explicit `CHAT_PROVIDER` in `.env` |
| CSS | Global design system in `workWeekTaskElements.css` + `dashboard.css`; `ww-` namespace prefix |

---


## Page naming

Some code and persisted keys use older feature names. Prefer the current nav labels in user-facing docs.

| Nav label | Route | Code / legacy name |
|-----------|-------|--------------------|
| Task Management | `/work-week` | Work Week |
| Metrics | `/dashboard` | Dashboard |
| Project Managers | `/project-managers` | Capacity planning |
| Past Reports | `/reports` | ReportArchive |
| Chat | `/chat` | Chat |
| Settings | `/settings` | Settings |

---


## Node version policy

- This repo is pinned to Node `22` via `.nvmrc`.
- **macOS / Linux:** before installing dependencies:

```bash
nvm install
nvm use
```

- **Windows:** install Node 22 from [nodejs.org](https://nodejs.org/), or use [nvm-windows](https://github.com/coreybutler/nvm-windows) / [fnm](https://github.com/Schniz/fnm) and select the version from `.nvmrc`.
- `npm install` runs a preinstall guard (`scripts/check-node-version.cjs`) and will fail fast if your Node major version does not match `.nvmrc`.
- `postinstall` runs `npm rebuild better-sqlite3` for Node. Browser API startup and tests also rebuild for Node; desktop startup rebuilds for Electron through `desktop:rebuild-native`.
- Stop the running workflow before switching runtimes. For recovery, use `npm rebuild better-sqlite3` before browser mode, or `npm run desktop:doctor` to rebuild and launch desktop mode.

---


## Server-side logging

All route modules and the proxy entry point use `server/lib/logger.mjs` via `createLogger(tag)`. Log lines are written to stdout/stderr in the format:

```
2026-06-30T14:23:01.452Z [INFO] [http] POST /api/dashboard/refresh → 200 (841ms)
2026-06-30T14:23:01.453Z [INFO] [dashboard] dashboard refresh completed
2026-06-30T14:23:05.120Z [ERROR] [report] generation failed  context deadline exceeded
```

**Tags:** `http` (request middleware), `server` (startup/DB), `jira` (proxy calls), `config`, `dashboard`, `report`, `chat`, `rovo`, `metadata`, `jira-core`, `jira-issue`.

**Log level** is controlled by `LOG_LEVEL` in `.env` (default `info`):

| Level | What is logged |
|-------|---------------|
| `error` | Failures only |
| `warn` | HTTP 4xx responses + missing env vars at startup |
| `info` | Every HTTP request (method, path, status, duration), dashboard refresh query type summary, report generation start, preset mutations (create/update/delete/import), issue mutations (comment push, status update, assignee update), server startup details |
| `debug` | All of the above **plus** every individual Jira API call (method, full URL, status code) |

Set `LOG_LEVEL=debug` when tracing Jira API issues. The HTTP request logger fires on `res.finish` so it always captures the final status code even for streamed responses.

### Upcoming due date banner (`useUpcomingDueBanner.js`)

`src/Pages/hooks/useUpcomingDueBanner.js` fetches `GET /api/dashboard/metrics` and `GET /api/jira/myself` in parallel, then filters `snapshot.dueByIssues` to only the current user's issues before the banner renders.

The filter uses **exact display name matching** (case-insensitive), with a secondary check against the email local-part (e.g. `"jane.doe"` → `"jane doe"` after normalising dots). Fuzzy/substring matching is intentionally not used here — the snapshot's `assignee` field is always a clean Jira display name string, so partial matches would risk showing other team members' tasks. If the banner shows no tasks but you expect some, confirm that your Jira `displayName` matches what is stored in the snapshot (`assignee` field in `due_by_issues_json`).

### Mentions call-out (`useMentionsCallout.js`, `server/lib/jiraMentions.mjs`)

`GET /api/jira/mentions` resolves the current user with `/rest/api/3/myself`, then runs `(comment ~ currentUser() OR description ~ currentUser()) AND updated >= -Nd AND statusCategory != Done` (up to 100 issues). Jira's text search cannot filter by comment date and can match loosely, so the server reads each candidate's comments (5 at a time, newest 100 per issue) and keeps only comments whose ADF body contains a `mention` node with the user's `accountId`, written by someone else inside the lookback window. A description counts when it contains that mention node, the issue was updated inside the window, and the reporter is someone else. Seen marks live in the site SQLite `mention_seen` table.

### Joke ticker (`useJokeTicker.js`, `server/lib/jokeFeed.mjs`)

The renderer never calls a joke site. `GET /api/jokes` reads one random page (30 jokes) of icanhazdadjoke's search results; the page count is learned from the first response. If that fails or nothing survives filtering, it asks JokeAPI for up to 10 single-line jokes from the Pun category only, with `safe-mode` and `blacklistFlags=nsfw,religious,political,racist,sexist,explicit`, and drops any joke still marked unsafe, flagged or Dark. Jokes over 240 characters are dropped, and every line from every source must also pass the kid-friendly filter in `server/lib/jokeBlockedTerms.mjs`: whole-word, case-insensitive terms grouped by type of phrase (see `JOKE_BLOCKED_TERM_TOPICS`: gender roles, sexual content, orientation, ethnicity, religion, politics, swearing and insults, disability/age/appearance, bathroom humor and illness, violence/drugs/alcohol, and family hardship such as abandonment, divorce, spouse jokes, dying and drinking), including slurs. Any match drops the joke, even when the use is innocent. The term lists are stored base64-encoded so offensive words never appear as readable text in the repo; view or edit them with `node scripts/joke-terms.mjs topics|list|add|remove`. Results are cached for 30 minutes and shared by every window (JokeAPI allows 120 requests a minute per client); after a failure the server keeps the last good jokes and waits 5 minutes before trying again. `useJokeTicker.js` mixes the returned lines with its built-in jokes, so the ticker still works offline. Because of this, the CSP `connect-src` is `'self'` only. Tests: `tests/jokeFeed.test.mjs`.

`src/Pages/hooks/useMentionsCallout.js` loads the list when the banner is enabled, re-checks every 15 minutes, and updates seen marks optimistically. `MentionsCalloutBanner.jsx` renders inside `WorkWeekHeaderBanners`. Banner on/off, open/collapsed, lookback days and **Show seen** are part of the `workWeekTasksHeaderPreferences` localStorage preference (`useWorkWeekHeaderPreferences.js`). Tests: `tests/jiraMentions.test.mjs`, `tests/mentionRoutes.test.mjs`.

---

[← Developer Guide index](../DEVELOPER_GUIDE.md)
