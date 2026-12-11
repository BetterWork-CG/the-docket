import { createNewsTickerFeed } from "../lib/newsTickerFeed.mjs";
import { createLogger } from "../lib/logger.mjs";

// News ticker: company, telecom, AI and weather lines, cached per upstream URL and shared by every window.
// Never errors, so the ticker just shows its "no headlines" line when the sources are unreachable.
export const registerNewsTickerRoutes = (app, { newsTickerFeed = createNewsTickerFeed({ log: createLogger("news-ticker") }) } = {}) => {
  app.get("/api/news-ticker", async (req, res) => {
    const result = await newsTickerFeed.getItems(req.query || {});
    res.setHeader("Cache-Control", "no-store");
    res.json(result);
  });
};
