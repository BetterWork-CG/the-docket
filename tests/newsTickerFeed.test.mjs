import { describe, it } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import {
  buildNewsQueries,
  createNewsTickerFeed,
  decodeXmlText,
  describeWeatherCode,
  interleaveByTopic,
  parseNewsRss,
  pickWeatherLines,
  sanitizeNewsTickerRequest,
  GOOGLE_NEWS_SEARCH_URL,
  OPEN_METEO_FORECAST_URL,
  OPEN_METEO_GEOCODING_URL,
} from "../server/lib/newsTickerFeed.mjs";
import { registerNewsTickerRoutes } from "../server/routes/newsTickerRoutes.mjs";
import { NEWS_TICKER_REGIONS, findNewsTickerRegion } from "../shared/newsTickerRegions.mjs";
import { sanitizeHeaderPreferences } from "../src/Pages/hooks/useWorkWeekHeaderPreferences.js";

const rssItem = ({ title, source = "Example News", link = "https://news.google.com/rss/articles/abc", date = "Wed, 09 Dec 2026 12:00:00 GMT" }) =>
  `<item><title>${title} - ${source}</title><link>${link}</link><pubDate>${date}</pubDate>`
  + `<source url="https://example.com">${source}</source></item>`;
const rss = (...items) => `<?xml version="1.0"?><rss><channel><title>feed</title>${items.join("")}</channel></rss>`;
const textResponse = (body, status = 200) => ({ ok: status < 400, status, text: async () => body, json: async () => JSON.parse(body) });
const jsonResponse = (data, status = 200) => ({ ok: status < 400, status, json: async () => data, text: async () => JSON.stringify(data) });

const forecast = (temperature, code, high, low) => ({
  current: { temperature_2m: temperature, weather_code: code },
  daily: { temperature_2m_max: [high], temperature_2m_min: [low] },
});

describe("news ticker request", () => {
  it("keeps only known topics, and drops company news when no company name is set", () => {
    const request = sanitizeNewsTickerRequest({ topics: "company,ai,bogus,weather", region: "gb" });
    assert.deepEqual(request.topics, ["ai", "weather"]);
    assert.equal(request.region.id, "gb");
    assert.equal(request.unit, "C");
    assert.deepEqual(sanitizeNewsTickerRequest({ topics: "company", company: "Acme" }).topics, ["company"]);
  });

  it("falls back to the default region and its unit, and strips query syntax from the company name", () => {
    const request = sanitizeNewsTickerRequest({ topics: "company", company: ' Acme "Corp" (x) ', region: "mars" });
    assert.equal(request.region.id, "us");
    assert.equal(request.unit, "F");
    assert.equal(request.company, "Acme Corp x");
  });

  it("searches Google News in the region's edition, or the US edition with the region named", () => {
    const uk = buildNewsQueries(sanitizeNewsTickerRequest({ topics: "company,telecom,weather", company: "Acme", region: "gb" }));
    assert.deepEqual(uk.map((query) => query.topic), ["company", "telecom", "weather"]);
    for (const { url } of uk) {
      assert.ok(url.startsWith(GOOGLE_NEWS_SEARCH_URL));
      assert.equal(new URL(url).searchParams.get("ceid"), "GB:en");
    }
    assert.match(new URL(uk[0].url).searchParams.get("q"), /^"Acme"/);
    assert.doesNotMatch(new URL(uk[2].url).searchParams.get("q"), /United Kingdom/);

    const [europe] = buildNewsQueries(sanitizeNewsTickerRequest({ topics: "weather", region: "europe" }));
    assert.equal(new URL(europe.url).searchParams.get("gl"), "US");
    assert.match(new URL(europe.url).searchParams.get("q"), /"Europe"/);

    const [local] = buildNewsQueries(sanitizeNewsTickerRequest({ topics: "weather", region: "us", area: "Dallas" }));
    assert.match(new URL(local.url).searchParams.get("q"), /"Dallas"/);
  });

  it("defaults to trusted outlets, with trade press only for its own topic", () => {
    const q = (query) => buildNewsQueries(sanitizeNewsTickerRequest(query)).map(({ url }) => new URL(url).searchParams.get("q"));
    const [company, telecom, ai, weather] = q({ topics: "company,telecom,ai,weather", company: "Acme" });
    for (const query of [company, telecom, ai, weather]) {
      assert.match(query, /\(site:apnews\.com OR site:reuters\.com OR site:bbc\.com OR site:bloomberg\.com OR site:axios\.com/);
      assert.match(query, /\) when:\d+d$/);
    }
    assert.match(telecom, /site:lightreading\.com/);
    assert.doesNotMatch(telecom, /technologyreview/);
    assert.match(ai, /site:technologyreview\.com/);
    assert.doesNotMatch(company, /lightreading|technologyreview/);
    assert.equal(sanitizeNewsTickerRequest({ sources: "bogus" }).source.id, "trusted");
  });

  it("limits searches to AP, or AP + Reuters, and never searches unfiltered", () => {
    const q = (sources) => new URL(buildNewsQueries(sanitizeNewsTickerRequest({ topics: "ai", sources }))[0].url).searchParams.get("q");
    assert.match(q("ap"), / site:apnews\.com when:2d$/);
    assert.match(q("wire"), / \(site:apnews\.com OR site:reuters\.com\) when:2d$/);
    assert.match(q("all"), /site:apnews\.com OR site:reuters\.com OR site:bbc\.com/);
  });

  it("has a city and a unit for every region", () => {
    for (const region of NEWS_TICKER_REGIONS) {
      assert.ok(region.cities.length > 0, region.id);
      assert.ok(["C", "F"].includes(region.unit), region.id);
    }
    assert.equal(findNewsTickerRegion("africa").label, "Africa");
  });
});

describe("news ticker parsing", () => {
  it("decodes entities and CDATA", () => {
    assert.equal(decodeXmlText("<![CDATA[AT&amp;T &#8216;5G&#8217; &lt;b&gt;]]>"), "AT&T ‘5G’");
  });

  it("reads Google News items, drops the source suffix and duplicates, newest first", () => {
    const items = parseNewsRss(rss(
      rssItem({ title: "Older story", date: "Tue, 08 Dec 2026 12:00:00 GMT" }),
      rssItem({ title: "Carrier launches 6G trial &amp; more", source: "Telecom Daily" }),
      rssItem({ title: "Older story", date: "Mon, 07 Dec 2026 12:00:00 GMT" }),
      rssItem({ title: "Bad link", link: "javascript:alert(1)" }),
    ), "telecom");
    assert.deepEqual(items.map((item) => item.text), ["Carrier launches 6G trial & more", "Bad link", "Older story"]);
    assert.equal(items[0].source, "Telecom Daily");
    assert.equal(items[0].topic, "telecom");
    assert.equal(items[1].link, "");
  });

  it("turns Open-Meteo results into one line per city", () => {
    const cities = [{ name: "Chicago" }, { name: "Dallas" }];
    const lines = pickWeatherLines([forecast(27.6, 71, 31.2, 18.9), { current: {} }], cities, "F");
    assert.deepEqual(lines.map((line) => line.text), ["Chicago: 28°F, light snow · high 31° / low 19°"]);
    assert.equal(pickWeatherLines(forecast(12, 0, 14, 8), [{ name: "Paris" }], "C")[0].text, "Paris: 12°C, clear · high 14° / low 8°");
    assert.equal(describeWeatherCode(95), "thunderstorms");
  });

  it("mixes topics round-robin", () => {
    assert.deepEqual(interleaveByTopic([["a1", "a2", "a3"], [], ["b1"]]), ["a1", "b1", "a2", "a3"]);
  });
});

describe("news ticker feed", () => {
  const makeFetch = (handlers, calls = []) => async (url) => {
    calls.push(String(url));
    for (const [prefix, respond] of handlers) if (String(url).startsWith(prefix)) return respond(String(url));
    throw new Error(`unexpected ${url}`);
  };

  it("puts weather conditions first, then interleaved headlines, and caches each source", async () => {
    const calls = [];
    const fetchImpl = makeFetch([
      [OPEN_METEO_FORECAST_URL, () => jsonResponse([forecast(10, 3, 12, 5), forecast(20, 0, 22, 15)])],
      [GOOGLE_NEWS_SEARCH_URL, (url) => textResponse(rss(rssItem({ title: `Story for ${new URL(url).searchParams.get("q").slice(0, 8)}` })))],
    ], calls);
    let time = 1000;
    const feed = createNewsTickerFeed({ fetchImpl, now: () => time });
    const first = await feed.getItems({ topics: "ai,weather,telecom", region: "ca" });
    assert.equal(first.region, "ca");
    assert.deepEqual(first.items.slice(0, 2).map((item) => item.topic), ["weather", "weather"]);
    assert.match(first.items[0].text, /^Toronto: 10°C, overcast/);
    assert.deepEqual(first.items.slice(2).map((item) => item.topic), ["telecom", "ai", "weather"]);
    const callCount = calls.length;
    assert.equal(callCount, 4);

    time += 60 * 1000;
    await feed.getItems({ topics: "ai,weather,telecom", region: "ca" });
    assert.equal(calls.length, callCount, "served from cache");
  });

  it("geocodes a typed area and uses it instead of the region's cities", async () => {
    const calls = [];
    const fetchImpl = makeFetch([
      [OPEN_METEO_GEOCODING_URL, () => jsonResponse({ results: [{ name: "Dallas", admin1: "Texas", latitude: 32.78, longitude: -96.8 }] })],
      [OPEN_METEO_FORECAST_URL, () => jsonResponse(forecast(55, 2, 60, 41))],
      [GOOGLE_NEWS_SEARCH_URL, () => textResponse(rss())],
    ], calls);
    const { items } = await createNewsTickerFeed({ fetchImpl }).getItems({ topics: "weather", region: "us", area: "Dallas" });
    assert.deepEqual(items.map((item) => item.text), ["Dallas, Texas: 55°F, partly cloudy · high 60° / low 41°"]);
    const forecastUrl = new URL(calls.find((url) => url.startsWith(OPEN_METEO_FORECAST_URL)));
    assert.equal(forecastUrl.searchParams.get("latitude"), "32.78");
    assert.equal(forecastUrl.searchParams.get("temperature_unit"), "fahrenheit");
  });

  it("keeps the last good headlines when a source fails, and backs off", async () => {
    let fail = false;
    let time = 0;
    const calls = [];
    const fetchImpl = makeFetch([[GOOGLE_NEWS_SEARCH_URL, () => {
      if (fail) throw new Error("offline");
      return textResponse(rss(rssItem({ title: "Still here" })));
    }]], calls);
    const feed = createNewsTickerFeed({ fetchImpl, now: () => time });
    assert.equal((await feed.getItems({ topics: "ai" })).items[0].text, "Still here");
    fail = true;
    time += 16 * 60 * 1000;
    assert.equal((await feed.getItems({ topics: "ai" })).items[0].text, "Still here");
    const afterFailure = calls.length;
    time += 60 * 1000;
    await feed.getItems({ topics: "ai" });
    assert.equal(calls.length, afterFailure, "waits before retrying");
  });

  it("returns nothing, without fetching, when no topics are usable", async () => {
    const feed = createNewsTickerFeed({ fetchImpl: async () => { throw new Error("should not fetch"); } });
    assert.deepEqual(await feed.getItems({ topics: "company" }), { items: [], region: "us", fetchedAt: null });
  });

  it("serves an empty list, not an error, when every source is unreachable", async () => {
    const app = express();
    registerNewsTickerRoutes(app, { newsTickerFeed: createNewsTickerFeed({ fetchImpl: async () => { throw new Error("offline"); } }) });
    const server = await new Promise((resolve) => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
    try {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api/news-ticker?topics=ai,weather&region=europe`);
      assert.equal(response.status, 200);
      const body = await response.json();
      assert.deepEqual(body.items, []);
      assert.equal(body.region, "europe");
    } finally {
      server.close();
    }
  });
});

describe("news ticker preferences", () => {
  it("defaults to the joke ticker and sanitizes news settings", () => {
    const defaults = sanitizeHeaderPreferences({});
    assert.equal(defaults.tickerMode, "jokes");
    assert.deepEqual(defaults.newsTopics, ["company", "telecom", "ai", "weather"]);
    assert.equal(defaults.newsCompany, "");
    assert.equal(defaults.newsRegion, "us");
    assert.equal(defaults.newsSources, "trusted");
    assert.equal(sanitizeHeaderPreferences({ newsSources: "wire" }).newsSources, "wire");
    assert.equal(sanitizeHeaderPreferences({ newsSources: "all" }).newsSources, "trusted");
    assert.equal(sanitizeHeaderPreferences({ newsSources: "bogus" }).newsSources, "trusted");
    const prefs = sanitizeHeaderPreferences({
      tickerMode: "news", newsTopics: ["ai", "nope"], newsRegion: "atlantis", newsUnit: "K", newsCompany: "x".repeat(200),
    });
    assert.equal(prefs.tickerMode, "news");
    assert.deepEqual(prefs.newsTopics, ["ai"]);
    assert.equal(prefs.newsRegion, "us");
    assert.equal(prefs.newsUnit, "auto");
    assert.equal(prefs.newsCompany.length, 80);
  });
});
