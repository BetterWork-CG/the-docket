# PR: News ticker keeps headlines on topic and opens on news

## Summary
With News & weather picked, the Task Management ticker showed the weather but no useful news. Headlines are now searched once per allowed outlet, checked against the outlet list and the topic, and the ticker opens on a headline with weather taking its turn like the other topics.

## Problem
| Symptom | Root cause |
|---------|------------|
| Telecom, AI and company headlines were off topic (politics, sports, world news) | Each query grouped every allowed outlet as `(site:a OR site:b …)`. With that group in the query, Google News stops matching the topic words and returns the outlets' general news |
| Dropping `site:` and filtering afterwards found almost nothing (live check: AI 0, company 0 of ~100 results) | An unfiltered search returns ~100 long-tail results that rarely include the allowed outlets |
| Some single-outlet searches still drifted off topic (election results under weather) | Google matches article bodies, not only headlines |
| Weather news was always empty for a postcode area | The typed text (`80026`) was searched as-is |
| Weather always showed and news seemed missing | Conditions were put ahead of everything, and every 15-minute refresh reset the ticker to item 1 |

## Changes
### Server
- `shared/newsTickerRegions.mjs`: `newsSourceFilter` replaced by `newsSourceSites(source, topic)` (general list plus that topic's trade press) and `isAllowedPublisher(publisherUrl, sites)` (exact host or subdomain; `notreuters.com` and `reuters.com.example.net` are rejected). Outlet lists unchanged.
- `server/lib/newsTickerFeed.mjs`:
  - `buildNewsQueries` returns `{ topic, urls, allowedSites }`: one search per allowed outlet with a single `site:` term, which keeps the topic words honored. Telecom and AI look back 3 days, weather 2.
  - `parseNewsRss` also reads each item's publisher (`<source url>`); `pickAllowedHeadlines` keeps allowed publishers only, drops repeats across outlets, sorts newest first, caps at 8 and strips the publisher URL.
  - `headlineMatchesTopic`: a headline must name its topic (telecom / AI / weather word lists, or the company name as a whole word).
  - A typed area is geocoded first and weather news is searched by its state or province.
  - Conditions now lead the weather group, and all groups are interleaved in topic order, so the ticker opens on a headline.
  - Cache size 60 → 120 entries (the trusted list is 26 searches, each cached 15 min).

### Client
- `src/Pages/hooks/useNewsTicker.js`: a refresh keeps the current position instead of jumping back to item 1.

## Test plan
- [x] `node --test tests/newsTickerFeed.test.mjs` (19 pass): one `site:` per query with topic words kept, allowed sites per source, publisher matching, topic check, filtering + cap, item order `[telecom, ai, weather(cond), weather(cond), weather(story)]`, state-based weather search
- [x] Full suite: only the 5 known baseline failures
- [x] `vite build`
- [x] Live check with saved settings (all topics, US, typed area, Trusted): telecom 8, AI 8, weather 1 condition + 2 stories, company 0 (no trusted-outlet headline named the company in the last 7 days)
- [ ] Manual: ticker opens on a headline, and stays on its item across a refresh

## Files touched
| Area | Path |
|------|------|
| Server | `server/lib/newsTickerFeed.mjs`, `shared/newsTickerRegions.mjs` |
| Client | `src/Pages/hooks/useNewsTicker.js` |
| Tests | `tests/newsTickerFeed.test.mjs` |
| Docs | `docs/PR_WriteUps/PR_NEWS_TICKER_ON_TOPIC.md` |
