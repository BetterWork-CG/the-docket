# PR: Kid-friendly word filter for the joke ticker

## Summary
Adds a second safety layer on top of JokeAPI's safe mode and blacklist flags. Every joke from every source must pass a blocked-terms filter, so the ticker stays clean and kid-friendly. The term lists are stored encoded, so no offensive words or slurs appear as readable text in the code, this diff or the docs.

## Problem
| Symptom | Root cause |
|---------|------------|
| No guarantee against jokes that target people's identity | JokeAPI's flags don't cover every kind of identity-based humor, and they are set by hand per joke |
| A single mis-flagged joke would reach the ticker | Only JokeAPI's own flags were checked |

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

Matching is case-insensitive and whole-word (a short term never matches inside a longer word), and covers plurals, possessives, prefixes, multi-word phrases, curly apostrophes and accents. A match drops the joke even if the use is innocent.

## Changes
### Server
- `server/lib/jokeBlockedTerms.mjs` (new): the topic descriptions above, the encoded term lists, and the matcher.
- `server/lib/jokeFeed.mjs`: JokeAPI and icanhazdadjoke lines go through the filter. JokeAPI stays limited to the Programming, Misc and Pun categories.

### Maintenance
- `scripts/joke-terms.mjs` (new): `topics` lists each type and its term count; `list <topic>` shows the terms; `add` / `remove <topic> <term>...` edit them in place.

## Test plan
- [x] `node --test tests/jokeFeed.test.mjs`: every term in every type is blocked (samples are generated from the encoded lists, so tests don't spell out the words); ordinary words and code terms still pass; plurals, possessives, prefixes and accents are covered; no duplicate terms; both API sources are filtered; every built-in ticker joke passes
- [x] `joke-terms.mjs` add then remove round-trips the file unchanged
- [x] Full suite: only the 5 known baseline failures
- [x] `vite build`

## Files touched
| Area | Path |
|------|------|
| Server | `server/lib/jokeBlockedTerms.mjs`, `server/lib/jokeFeed.mjs` |
| Scripts | `scripts/joke-terms.mjs` |
| Tests | `tests/jokeFeed.test.mjs` |
| Docs | `docs/dev/architecture.md`, `docs/dev/jira-and-api.md`, `docs/dev/repo-layout.md`, `docs/user/task-management.md` |
