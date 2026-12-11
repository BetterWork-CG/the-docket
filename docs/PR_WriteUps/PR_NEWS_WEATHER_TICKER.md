# PR: News and weather ticker option

## Summary
The Task Management ticker can now show practical news instead of jokes: headlines about your company, telecom and AI, plus weather news and current conditions for a picked region (worldwide, a continent, a country, or a typed city). Jokes stay the default; switch in Header options or Settings → Work Week header.

## Problem
| Symptom | Root cause |
|---------|------------|
| The header ticker could only show jokes | No other feed existed, and the renderer CSP (`connect-src 'self'`) blocks calling news or weather hosts from the page |

## Changes
### Server
- `server/lib/newsTickerFeed.mjs` + `server/routes/newsTickerRoutes.mjs`: `GET /api/news-ticker?topics=&company=&region=&area=&unit=`. Same server-side pattern as `/api/jokes`. No API keys:
  - Google News RSS search for company (`"<name>" when:7d`), telecom, AI and weather headlines, in the region's English edition when it has one (US, GB, CA, AU, IN, IE, NZ, ZA, NG, KE, PH, SG), otherwise the US edition with the region name in the query.
  - Open-Meteo forecast for current conditions and today's high/low in a few cities of the region, or in a typed city via Open-Meteo geocoding.
  - Each upstream URL is cached on its own (news 15 min, weather 20 min, geocoding 24 h); failures keep the last good result and back off 5 min. Never errors.
- News sources setting, default **Trusted outlets**: a fixed allowlist picked for factual reliability, not politics (AP, Reuters, BBC, Bloomberg, Axios, plus Light Reading / Fierce Network / RCR Wireless for telecom and MIT Technology Review / IEEE Spectrum / Ars Technica for AI). Other choices: Wire services only (AP + Reuters) or AP only. There is deliberately no unfiltered option, and the list has no right-leaning or strongly left-leaning outlets. Applied as Google News `site:` filters; AP has no public RSS of its own.
- `shared/newsTickerRegions.mjs`: region list (worldwide, 6 continents, 23 countries) with cities, editions and default °F/°C.

### UI
- Header options: "Joke ticker" is now "Ticker" with a Jokes / News & weather picker.
- News banner: topic label, linked headline and source, ‹ n/N › controls. Rotates every 12 s, pauses on hover or focus, refetches every 15 min.
- Settings → Work Week header: topics, news sources, company name, weather region, optional city, temperature unit.
- The company name and city live only in local settings (localStorage); nothing company-specific is in the repo.
- Electron: `news.google.com` added to the external-link allowlist so headlines open in the browser.

## Test plan
- [x] `node --test tests/newsTickerFeed.test.mjs` (16 tests: request sanitizing, query building per region, RSS parsing, weather lines, caching, back-off, offline route, preferences)
- [x] `npm test`: only the 4 known `combinedWorkReportsClient` baseline failures
- [x] `vite build`
- [x] Headless screenshots with mocked feeds (ticker + settings)
- [ ] On the Mac (live network): switch to News & weather, set a company and region, confirm headlines and conditions load and a headline opens in the browser

## Files touched
| Area | Path |
|------|------|
| Server feed | `server/lib/newsTickerFeed.mjs`, `server/routes/newsTickerRoutes.mjs`, `server/jiraProxy.mjs` |
| Shared | `shared/newsTickerRegions.mjs` |
| Client | `src/Pages/hooks/useNewsTicker.js`, `src/Pages/hooks/useWorkWeekHeaderPreferences.js`, `src/Pages/components/WorkWeekHeaderBanners.jsx`, `src/Pages/components/TaskManagerHeaderPanel.jsx`, `src/Pages/WorkWeekTasks.jsx`, `src/services/jiraClient.js`, `src/Pages/workWeekTaskElements.css` |
| Settings | `src/Pages/Settings/components/WorkWeekHeaderSection.jsx` |
| Electron | `electron/main.cjs` |
| Tests | `tests/newsTickerFeed.test.mjs` |
