import { createJokeFeed } from "../lib/jokeFeed.mjs";
import { createLogger } from "../lib/logger.mjs";

// Joke ticker: one cached, server-side fetch shared by every window. Never errors, so the ticker
// just falls back to its built-in jokes when the APIs are unreachable.
export const registerJokeRoutes = (app, { jokeFeed = createJokeFeed({ log: createLogger("jokes") }) } = {}) => {
  app.get("/api/jokes", async (_req, res) => {
    const { jokes, source, fetchedAt } = await jokeFeed.getJokes();
    res.setHeader("Cache-Control", "no-store");
    res.json({ jokes, source, fetchedAt: fetchedAt ? new Date(fetchedAt).toISOString() : null });
  });
};
