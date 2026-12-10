# PR: Kid-friendly joke ticker (dad jokes first, word filter, ticker on top)

## Summary
Adds a second safety layer on top of JokeAPI's safe mode and blacklist flags. Every joke from every source must pass a blocked-terms filter, so the ticker stays clean and kid-friendly. The term lists are stored encoded, so no offensive words or slurs appear as readable text in the code, this diff or the docs. The ticker now gets its jokes from icanhazdadjoke first, with JokeAPI limited to puns as the backup, and it moves above the Mentions and Upcoming due dates banners.

## Problem
| Symptom | Root cause |
|---------|------------|
| No guarantee against jokes that target people's identity | JokeAPI's flags don't cover every kind of identity-based humor, and they are set by hand per joke |
| A single mis-flagged joke would reach the ticker | Only JokeAPI's own flags were checked |
| JokeAPI's Programming jokes included adult themes (e.g. a parent walking out) that no flag covers | JokeAPI was the primary source, with Programming and Misc categories |
| The ticker sat between the other banners | It rendered after Mentions |

## What is filtered
A joke is skipped if it contains a phrase from any of these types:

| Type | Covers |
|------|--------|
| Gender | Gender roles, spouses and relationships (sexist and misogynist humor) |
| Sexual | Sexual content, nudity and body parts |
| Orientation | Sexual orientation and gender identity, including slurs |
| Ethnicity | Race, ethnicity, nationality and immigration stereotypes, including slurs |
| Religion | Religion, religious figures and places of worship |
| Politics | Politics, parties, politicians and extremist movements |
| Language | Swearing, insults, ableist slurs and body shaming |
| People | Disability, mental health, age, appearance, poverty and name-calling stereotypes |
| Gross | Bathroom humor, illness, disease and real-world tragedies |
| Mature | Violence, death, weapons, drugs, alcohol and smoking |
| Themes | Family hardship and adult themes: abandonment, divorce, marriage and spouse jokes, dying and drinking |

Matching is case-insensitive and whole-word (a short term never matches inside a longer word), and covers plurals, possessives, prefixes, multi-word phrases, curly apostrophes and accents. A match drops the joke even if the use is innocent.

## Changes
### Server
- `server/lib/jokeBlockedTerms.mjs` (new): the topic descriptions above, the encoded term lists, and the matcher.
- `server/lib/jokeFeed.mjs`: icanhazdadjoke is now the primary source (one random page of 30 from its search endpoint; the page count is learned from the first response). JokeAPI is the backup, limited to the Pun category, still in safe mode with every blacklist flag. Every line from both sources goes through the filter.

### UI
- `src/Pages/components/WorkWeekHeaderBanners.jsx`: the joke ticker renders first, above Mentions of me and My upcoming due dates. Markup and styles are unchanged.

### Maintenance
- `scripts/joke-terms.mjs` (new): `topics` lists each type and its term count; `list <topic>` shows the terms; `add` / `remove <topic> <term>...` edit them in place.

## Test plan
- [x] `node --test tests/jokeFeed.test.mjs`: every term in every type is blocked (samples are generated from the encoded lists, so tests don't spell out the words); ordinary words and code terms still pass; plurals, possessives, prefixes and accents are covered; no duplicate terms; both API sources are filtered; every built-in ticker joke passes; icanhazdadjoke is tried first and JokeAPI puns only as backup; caching, random page and failure backoff
- [x] `joke-terms.mjs` add then remove round-trips the file unchanged
- [x] Full suite: only the 5 known baseline failures
- [x] `vite build`
- [ ] Manual: ticker shows dad jokes and sits above Mentions and Upcoming due dates

## Files touched
| Area | Path |
|------|------|
| Server | `server/lib/jokeBlockedTerms.mjs`, `server/lib/jokeFeed.mjs` |
| UI | `src/Pages/components/WorkWeekHeaderBanners.jsx` |
| Scripts | `scripts/joke-terms.mjs` |
| Tests | `tests/jokeFeed.test.mjs` |
| Docs | `README.md`, `docs/dev/architecture.md`, `docs/dev/jira-and-api.md`, `docs/dev/repo-layout.md`, `docs/user/task-management.md` |
