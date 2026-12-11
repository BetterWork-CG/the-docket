import React from "react";
import { fetchNewsTicker } from "../../services/jiraClient";

const REFRESH_MS = 15 * 60 * 1000;
const ROTATE_MS = 12 * 1000;
const TYPING_DEBOUNCE_MS = 800;

// Company and area are typed in Settings; wait for a pause before refetching.
const useDebouncedValue = (value, delayMs) => {
  const [debounced, setDebounced] = React.useState(value);
  React.useEffect(() => {
    const timeoutId = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timeoutId);
  }, [value, delayMs]);
  return debounced;
};

export const NEWS_TOPIC_LABELS = { company: "Company", telecom: "Telecom", ai: "AI", weather: "Weather" };

// Practical alternative to the joke ticker: headlines and weather from the local API server
// (Google News RSS + Open-Meteo, cached there). Rotates every 12 seconds unless paused (hover or focus).
export const useNewsTicker = (enabled, { newsTopics, newsCompany, newsRegion, newsArea, newsUnit, newsSources }) => {
  const [items, setItems] = React.useState([]);
  const [index, setIndex] = React.useState(0);
  const [status, setStatus] = React.useState("idle");
  const [paused, setPaused] = React.useState(false);

  const company = useDebouncedValue(newsCompany.trim(), TYPING_DEBOUNCE_MS);
  const area = useDebouncedValue(newsArea.trim(), TYPING_DEBOUNCE_MS);
  const topics = React.useMemo(
    () => newsTopics.filter((topic) => topic !== "company" || company),
    [newsTopics, company],
  );
  const topicKey = topics.join(",");

  const load = React.useCallback(async () => {
    if (!topicKey) {
      setItems([]);
      setStatus("no-topics");
      return;
    }
    setStatus((prev) => (prev === "ready" ? prev : "loading"));
    try {
      const data = await fetchNewsTicker({
        topics: topicKey.split(","),
        company,
        region: newsRegion,
        area,
        unit: newsUnit === "auto" ? "" : newsUnit,
        sources: newsSources,
      });
      const next = (Array.isArray(data?.items) ? data.items : []).filter((item) => item?.text);
      // Keep the position on refresh; the index wraps if the list got shorter.
      setItems(next);
      setStatus(next.length ? "ready" : "empty");
    } catch {
      // API server unreachable: keep what we have.
      setStatus((prev) => (prev === "ready" ? prev : "empty"));
    }
  }, [topicKey, company, newsRegion, area, newsUnit, newsSources]);

  React.useEffect(() => {
    if (!enabled) return undefined;
    void load();
    const intervalId = window.setInterval(() => void load(), REFRESH_MS);
    return () => window.clearInterval(intervalId);
  }, [enabled, load]);

  React.useEffect(() => {
    if (!enabled || paused || items.length < 2) return undefined;
    const intervalId = window.setInterval(() => setIndex((prev) => (prev + 1) % items.length), ROTATE_MS);
    return () => window.clearInterval(intervalId);
  }, [enabled, paused, items.length]);

  const step = React.useCallback((delta) => {
    setIndex((prev) => (items.length ? (prev + delta + items.length) % items.length : 0));
  }, [items.length]);

  return {
    item: items.length ? items[index % items.length] : null,
    index,
    count: items.length,
    status,
    setPaused,
    next: () => step(1),
    previous: () => step(-1),
  };
};
