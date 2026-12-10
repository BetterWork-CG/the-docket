import React from "react";
import { fetchTickerJokes } from "../../services/jiraClient";

const TEN_MINUTES_MS = 10 * 60 * 1000;

const JOKE_TICKER_ITEMS = [
  "Manager mode: turning coffee into completed tickets.",
  "I don't procrastinate, I run backlog grooming drills.",
  "My favorite cardio is sprint planning.",
  "Task juggling level: circus-grade project management.",
  "Current KPI: fewer tabs, more done.",
  "There are only two hard things in task management: estimation, prioritization, and remembering what the third one was.",
  "I closed three tabs today and called it workflow optimization.",
];

const shuffleItems = (items) => {
  const shuffled = [...items];

  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }

  return shuffled;
};

export const useJokeTicker = (enabled = true) => {
  const [jokeIndex, setJokeIndex] = React.useState(0);
  const [apiJokes, setApiJokes] = React.useState([]);

  const tickerJokes = React.useMemo(() => {
    if (apiJokes.length === 0) {
      return JOKE_TICKER_ITEMS;
    }

    return [...apiJokes, ...JOKE_TICKER_ITEMS];
  }, [apiJokes]);

  // The API server fetches from JokeAPI (safe mode, all blacklist flags) and caches the result;
  // if it has nothing, the ticker keeps showing the built-in jokes above.
  const fetchApiJokes = React.useCallback(async () => {
    try {
      const data = await fetchTickerJokes();
      const lines = (Array.isArray(data?.jokes) ? data.jokes : [])
        .map((line) => String(line || "").trim())
        .filter(Boolean);
      setApiJokes(shuffleItems(lines));
    } catch {
      // Offline or API server unavailable: keep whatever jokes we already have.
    }
  }, []);

  React.useEffect(() => {
    if (!enabled) {
      return;
    }
    fetchApiJokes();
  }, [enabled, fetchApiJokes]);

  React.useEffect(() => {
    if (!enabled) {
      return;
    }
    const intervalId = window.setInterval(() => {
      void fetchApiJokes();
      setJokeIndex((prev) => (prev + 1) % tickerJokes.length);
    }, TEN_MINUTES_MS);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [enabled, fetchApiJokes, tickerJokes.length]);

  React.useEffect(() => {
    setJokeIndex((prev) => (prev >= tickerJokes.length ? 0 : prev));
  }, [tickerJokes.length]);

  return { tickerJokes, jokeIndex };
};
