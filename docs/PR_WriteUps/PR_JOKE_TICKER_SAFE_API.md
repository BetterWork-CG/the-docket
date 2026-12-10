# PR: Joke ticker pulls safe jokes through the local API

## Summary
The Task Management joke ticker now gets its jokes from JokeAPI in safe mode with every blacklist flag set, fetched and cached by the Express server. The renderer no longer talks to any joke site, so the Content Security Policy `connect-src` is back to `'self'`.

## Problem
| Symptom | Root cause |
|---------|------------|
| Ticker could show jokes we haven't vetted for work | JokeAPI was called with `safe-mode` only, no blacklist flags, and results weren't checked |
| CSP allowed two third-party hosts | The renderer fetched `icanhazdadjoke.com` and `v2.jokeapi.dev` directly |
| Every window hit the joke APIs every 10 minutes | No shared cache |

## Changes
### Server
- `server/lib/jokeFeed.mjs`: JokeAPI (`Programming,Misc,Pun`, `safe-mode`, `type=single`, `amount=10`, `blacklistFlags=nsfw,religious,political,racist,sexist,explicit`), then drops anything still unsafe, flagged, Dark or over 240 chars. icanhazdadjoke is the backup. 30 min cache, one shared in-flight request, 5 s timeout, 5 min backoff after a failure that keeps the last good jokes.
- `server/routes/jokeRoutes.mjs`: `GET /api/jokes` → `{ jokes, source, fetchedAt }`, always 200.
- `server/jiraProxy.mjs`, `vite.config.js`: joke hosts removed from `connect-src`.

### Client
- `src/Pages/hooks/useJokeTicker.js`: calls `fetchTickerJokes()` instead of the joke sites; built-in jokes stay as the offline fallback. On/off toggle unchanged.
- `src/services/jiraClient.js`: `fetchTickerJokes()`; `/api/jokes` is site-independent (no site headers).

## Test plan
- [x] `node --test tests/jokeFeed.test.mjs` (filtering, URL flags, cache, fallback, backoff, route)
- [x] `tests/electronContentSecurityPolicy.test.mjs` now asserts `connect-src` is `'self'` only
- [x] Full suite: only the 5 known baseline failures
- [x] `vite build`
- [ ] Manual: `curl http://127.0.0.1:8787/api/jokes` returns `source: "jokeapi"` and jokes; ticker shows them; offline shows built-ins

## Files touched
| Area | Path |
|------|------|
| Server | `server/lib/jokeFeed.mjs`, `server/routes/jokeRoutes.mjs`, `server/jiraProxy.mjs` |
| Client | `src/Pages/hooks/useJokeTicker.js`, `src/services/jiraClient.js` |
| Config | `vite.config.js` |
| Tests | `tests/jokeFeed.test.mjs`, `tests/electronContentSecurityPolicy.test.mjs` |
| Docs | `README.md`, `docs/dev/architecture.md`, `docs/dev/jira-and-api.md`, `docs/dev/repo-layout.md`, `docs/user/task-management.md` |
