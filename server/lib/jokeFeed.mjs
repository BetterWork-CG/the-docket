// Joke ticker feed: fetches clean jokes server-side so the renderer CSP needs no third-party hosts.
// JokeAPI (https://v2.jokeapi.dev, 120 req/min per client) is the primary source, in safe mode with
// every blacklist flag set; icanhazdadjoke (clean dad jokes only) is the backup. The ticker's built-in
// jokes stay in the client as the offline fallback. Every line from every source must also pass the
// kid-friendly blocked-terms filter (jokeBlockedTerms.mjs).

import { isKidFriendlyJoke } from "./jokeBlockedTerms.mjs";

export const JOKE_BLACKLIST_FLAGS = ["nsfw", "religious", "political", "racist", "sexist", "explicit"];
export const JOKEAPI_URL = "https://v2.jokeapi.dev/joke/Programming,Misc,Pun"
  + `?safe-mode&type=single&amount=10&lang=en&blacklistFlags=${JOKE_BLACKLIST_FLAGS.join(",")}`;
export const DAD_JOKE_URL = "https://icanhazdadjoke.com/";

const CACHE_TTL_MS = 30 * 60 * 1000;
const FAILURE_BACKOFF_MS = 5 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 5000;
const MAX_JOKE_LENGTH = 240;
const HEADERS = { Accept: "application/json", "User-Agent": "TheDocket joke ticker" };

const cleanLine = (value) => {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  return text && text.length <= MAX_JOKE_LENGTH && isKidFriendlyJoke(text) ? text : "";
};

// Belt and braces: JokeAPI's safe mode already filters, but drop anything it still marks unsafe or flagged.
export const pickSafeJokeApiLines = (data) => {
  if (!data || data.error) return [];
  const jokes = Array.isArray(data.jokes) ? data.jokes : [data];
  return jokes
    .filter((joke) => joke?.type === "single" && joke.safe === true && joke.category !== "Dark")
    .filter((joke) => !Object.values(joke.flags || {}).some(Boolean))
    .map((joke) => cleanLine(joke.joke))
    .filter(Boolean);
};

const readJson = async (fetchImpl, url) => {
  const response = await fetchImpl(url, { headers: HEADERS, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
};

export const createJokeFeed = ({ fetchImpl = globalThis.fetch, now = () => Date.now(), log } = {}) => {
  let cache = { jokes: [], source: "none", fetchedAt: 0, expiresAt: 0 };
  let inFlight = null;

  const fetchFresh = async () => {
    try {
      const jokes = [...new Set(pickSafeJokeApiLines(await readJson(fetchImpl, JOKEAPI_URL)))];
      if (jokes.length) return { jokes, source: "jokeapi" };
    } catch (error) {
      log?.warn?.("JokeAPI request failed", { error: String(error?.message || error) });
    }
    try {
      const line = cleanLine((await readJson(fetchImpl, DAD_JOKE_URL))?.joke);
      if (line) return { jokes: [line], source: "icanhazdadjoke" };
    } catch (error) {
      log?.warn?.("icanhazdadjoke request failed", { error: String(error?.message || error) });
    }
    return { jokes: [], source: "none" };
  };

  const getJokes = async () => {
    if (now() < cache.expiresAt) return cache;
    if (!inFlight) {
      inFlight = fetchFresh().then(({ jokes, source }) => {
        const fetchedAt = now();
        // On failure keep serving the last good jokes, and wait before trying the APIs again.
        cache = jokes.length
          ? { jokes, source, fetchedAt, expiresAt: fetchedAt + CACHE_TTL_MS }
          : { ...cache, expiresAt: fetchedAt + FAILURE_BACKOFF_MS };
        return cache;
      }).finally(() => { inFlight = null; });
    }
    return inFlight;
  };

  return { getJokes };
};
