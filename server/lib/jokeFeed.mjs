// Joke ticker feed: fetches clean jokes server-side so the renderer CSP needs no third-party hosts.
// icanhazdadjoke (https://icanhazdadjoke.com, clean dad jokes only) is the primary source: one random
// page of its search results per refresh. JokeAPI (https://v2.jokeapi.dev) is the backup, limited to the
// Pun category in safe mode with every blacklist flag set. The ticker's built-in jokes stay in the
// client as the offline fallback. Every line from every source must also pass the
// kid-friendly blocked-terms filter (jokeBlockedTerms.mjs).

import { isKidFriendlyJoke } from "./jokeBlockedTerms.mjs";

export const JOKE_BLACKLIST_FLAGS = ["nsfw", "religious", "political", "racist", "sexist", "explicit"];
export const JOKEAPI_URL = "https://v2.jokeapi.dev/joke/Pun"
  + `?safe-mode&type=single&amount=10&lang=en&blacklistFlags=${JOKE_BLACKLIST_FLAGS.join(",")}`;
export const DAD_JOKE_SEARCH_URL = "https://icanhazdadjoke.com/search";
const DAD_JOKE_PAGE_SIZE = 30;
export const dadJokePageUrl = (page) => `${DAD_JOKE_SEARCH_URL}?limit=${DAD_JOKE_PAGE_SIZE}&page=${page}`;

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

export const pickDadJokeLines = (data) =>
  (Array.isArray(data?.results) ? data.results : []).map((item) => cleanLine(item?.joke)).filter(Boolean);

export const createJokeFeed = ({
  fetchImpl = globalThis.fetch,
  now = () => Date.now(),
  random = Math.random,
  log,
} = {}) => {
  let cache = { jokes: [], source: "none", fetchedAt: 0, expiresAt: 0 };
  let inFlight = null;
  // Learned from the first response; until then only page 1 is known to exist.
  let dadJokePages = 1;

  const fetchFresh = async () => {
    try {
      const page = 1 + Math.floor(random() * dadJokePages);
      const data = await readJson(fetchImpl, dadJokePageUrl(page));
      const totalPages = Number(data?.total_pages);
      if (Number.isInteger(totalPages) && totalPages > 0) dadJokePages = totalPages;
      const jokes = [...new Set(pickDadJokeLines(data))];
      if (jokes.length) return { jokes, source: "icanhazdadjoke" };
    } catch (error) {
      log?.warn?.("icanhazdadjoke request failed", { error: String(error?.message || error) });
    }
    try {
      const jokes = [...new Set(pickSafeJokeApiLines(await readJson(fetchImpl, JOKEAPI_URL)))];
      if (jokes.length) return { jokes, source: "jokeapi" };
    } catch (error) {
      log?.warn?.("JokeAPI request failed", { error: String(error?.message || error) });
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
