// News ticker feed: the practical alternative to the joke ticker. Fetched server-side so the renderer
// CSP (connect-src 'self') needs no third-party hosts. Neither source needs an API key:
//   - Google News RSS search (https://news.google.com/rss/search) for company, telecom, AI and weather
//     headlines, using the picked region's English edition when it has one. Each topic is searched
//     once per allowed outlet (one site: term each), and only headlines whose publisher is on the
//     picked outlet list are kept (see NEWS_TICKER_SOURCES).
//   - Open-Meteo (https://open-meteo.com) for current conditions in the picked region or local area,
//     with its geocoding API to look up a typed city.
// The company name comes from the user's local settings on each request; nothing company-specific is
// stored in the repo. Every upstream URL is cached on its own so windows and topics share fetches.

import {
  findNewsTickerRegion,
  findNewsTickerSource,
  newsSourceSites,
  isAllowedPublisher,
  NEWS_TICKER_TOPIC_IDS,
  MAX_COMPANY_NAME_LENGTH,
  MAX_LOCAL_AREA_LENGTH,
} from "../../shared/newsTickerRegions.mjs";

export const GOOGLE_NEWS_SEARCH_URL = "https://news.google.com/rss/search";
export const OPEN_METEO_FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
export const OPEN_METEO_GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search";

const NEWS_TTL_MS = 15 * 60 * 1000;
const WEATHER_TTL_MS = 20 * 60 * 1000;
const GEOCODE_TTL_MS = 24 * 60 * 60 * 1000;
const FAILURE_BACKOFF_MS = 5 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 6000;
const MAX_CACHE_ENTRIES = 120;
const MAX_HEADLINES_PER_TOPIC = 8;
const MAX_HEADLINE_LENGTH = 220;
const USER_AGENT = "TheDocket news ticker";

const TOPIC_QUERIES = {
  telecom: "(telecom OR telecommunications OR 5G OR broadband OR \"wireless carrier\" OR \"fiber network\") when:3d",
  ai: "(\"artificial intelligence\" OR \"generative AI\" OR \"AI model\" OR \"AI agents\") when:3d",
};

// A headline must name its topic: some outlets' site: results drift off the search words.
const TOPIC_HEADLINE_PATTERNS = {
  telecom: /telecom|\b[456]G\b|broadband|wireless|carrier|fib(?:er|re)|spectrum|cell(?:ular| tower)|mobile network|satellite internet|\bFCC\b|Verizon|AT&T|T-Mobile|Comcast|Charter|Starlink|Nokia|Ericsson|Vodafone|BT\b/i,
  ai: /\bAI\b|artificial intelligence|machine learning|chatbot|\bLLMs?\b|OpenAI|Anthropic|Claude|ChatGPT|Gemini|DeepMind|Copilot|neural|generative|data cent(?:er|re)|Nvidia/i,
  weather: /\b(?:weather|forecasts?|storms?|snow\w*|rain(?:s|fall|storms?|y)?|cold|heat(?:wave)?s?|winds?|freez\w*|frost\w*|temperatures?|hurricanes?|tornado\w*|flood\w*|blizzards?|drought\w*|wildfires?|icy|chill\w*|typhoons?|cyclones?)\b/i,
};
const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const headlineMatchesTopic = (text, topic, company = "") => {
  if (topic === "company") return Boolean(company) && new RegExp(`\\b${escapeRegExp(company)}\\b`, "i").test(text);
  return TOPIC_HEADLINE_PATTERNS[topic]?.test(text) ?? true;
};

const clip = (value, max) => String(value || "").replace(/\s+/g, " ").trim().slice(0, max);

export const sanitizeNewsTickerRequest = (query = {}) => {
  const requested = String(query.topics || "").split(",").map((topic) => topic.trim());
  const topics = NEWS_TICKER_TOPIC_IDS.filter((topic) => requested.includes(topic));
  const company = clip(query.company, MAX_COMPANY_NAME_LENGTH).replace(/["()]/g, "");
  const area = clip(query.area, MAX_LOCAL_AREA_LENGTH);
  const region = findNewsTickerRegion(String(query.region || ""));
  const unit = query.unit === "F" || query.unit === "C" ? query.unit : region.unit;
  return {
    topics: topics.filter((topic) => topic !== "company" || company),
    company,
    area,
    region,
    unit,
    source: findNewsTickerSource(String(query.sources || "")),
  };
};

export const googleNewsUrl = (query, edition = "US") => {
  const params = new URLSearchParams({ q: query, hl: `en-${edition}`, gl: edition, ceid: `${edition}:en` });
  return `${GOOGLE_NEWS_SEARCH_URL}?${params}`;
};

// One entry per topic, with one search URL per allowed outlet. A single site: term keeps Google News
// matching the topic words; a grouped (site:a OR site:b) filter does not, and a search with no site:
// term returns ~100 long-tail results that rarely include the allowed outlets.
// areaPlace: the typed area as a place name (the geocoded state or province), used for weather news.
export const buildNewsQueries = ({ topics, company, area, areaPlace, region, source = findNewsTickerSource("") }) => {
  const edition = region.edition || "US";
  // A region without its own edition is searched in the US edition with its name in the query.
  const place = areaPlace || area || (region.edition || region.id === "world" ? "" : region.label);
  const quotedPlace = place ? ` "${place.replace(/"/g, "")}"` : "";
  const query = (topic, site) => {
    const on = ` site:${site}`;
    if (topic === "company") return `"${company}"${on} when:7d`;
    if (topic === "weather") return `(weather OR forecast OR storm)${quotedPlace}${on} when:2d`;
    return TOPIC_QUERIES[topic].replace(/ when:/, `${on} when:`);
  };
  return topics.map((topic) => {
    const allowedSites = newsSourceSites(source, topic);
    return { topic, urls: allowedSites.map((site) => googleNewsUrl(query(topic, site), edition)), allowedSites };
  });
};

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " " };
export const decodeXmlText = (value) => String(value || "")
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
  .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code) => {
    if (code[0] === "#") {
      const point = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(point) && point > 0 && point < 0x110000 ? String.fromCodePoint(point) : "";
    }
    return ENTITIES[code.toLowerCase()] ?? match;
  })
  .replace(/<[^>]*>/g, "")
  .replace(/\s+/g, " ")
  .trim();

const tagText = (xml, tag) => {
  const match = xml.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i"));
  return match ? decodeXmlText(match[1]) : "";
};

const safeLink = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
};

// Google News titles end in " - Source"; the source is shown separately, so drop it from the headline.
export const parseNewsRss = (xml, topic) => {
  const items = String(xml || "").match(/<item[\s>][\s\S]*?<\/item>/gi) || [];
  const seen = new Set();
  return items.map((item) => {
    const source = tagText(item, "source");
    const publisherUrl = item.match(/<source\s[^>]*url="([^"]*)"/i)?.[1] || "";
    let title = tagText(item, "title");
    if (source && title.endsWith(` - ${source}`)) title = title.slice(0, -(source.length + 3)).trim();
    const published = Date.parse(tagText(item, "pubDate"));
    return {
      topic,
      text: clip(title, MAX_HEADLINE_LENGTH),
      source: clip(source, 80),
      link: safeLink(tagText(item, "link")),
      publishedAt: Number.isFinite(published) ? new Date(published).toISOString() : null,
      publisherUrl: decodeXmlText(publisherUrl),
    };
  }).filter((entry) => {
    const key = entry.text.toLowerCase();
    if (!entry.text || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).sort((a, b) => String(b.publishedAt || "").localeCompare(String(a.publishedAt || "")));
};

// Keep headlines from the allowed outlets only (the site: search can still return syndicated copies),
// without repeats, newest first, up to 8, and drop the publisher URL.
export const pickAllowedHeadlines = (items, allowedSites, { topic, company } = {}) => {
  const seen = new Set();
  return (items || [])
    .filter((item) => {
      const key = item.text.toLowerCase();
      if (seen.has(key) || !isAllowedPublisher(item.publisherUrl, allowedSites)) return false;
      if (topic && !headlineMatchesTopic(item.text, topic, company)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => String(b.publishedAt || "").localeCompare(String(a.publishedAt || "")))
    .slice(0, MAX_HEADLINES_PER_TOPIC)
    .map(({ publisherUrl, ...item }) => item);
};

// WMO weather interpretation codes, as Open-Meteo reports them.
const WEATHER_CODES = [
  [[0], "clear"], [[1], "mostly clear"], [[2], "partly cloudy"], [[3], "overcast"], [[45, 48], "fog"],
  [[51, 53, 55], "drizzle"], [[56, 57], "freezing drizzle"], [[61], "light rain"], [[63], "rain"],
  [[65], "heavy rain"], [[66, 67], "freezing rain"], [[71], "light snow"], [[73], "snow"], [[75], "heavy snow"],
  [[77], "snow grains"], [[80, 81], "rain showers"], [[82], "heavy showers"], [[85, 86], "snow showers"],
  [[95], "thunderstorms"], [[96, 99], "thunderstorms with hail"],
];
export const describeWeatherCode = (code) =>
  WEATHER_CODES.find(([codes]) => codes.includes(Number(code)))?.[1] || "";

export const openMeteoForecastUrl = (cities, unit) => {
  const params = new URLSearchParams({
    latitude: cities.map((place) => place.latitude).join(","),
    longitude: cities.map((place) => place.longitude).join(","),
    current: "temperature_2m,weather_code",
    daily: "temperature_2m_max,temperature_2m_min",
    forecast_days: "1",
    timezone: "auto",
    temperature_unit: unit === "F" ? "fahrenheit" : "celsius",
  });
  return `${OPEN_METEO_FORECAST_URL}?${params}`;
};

export const openMeteoGeocodeUrl = (name) =>
  `${OPEN_METEO_GEOCODING_URL}?${new URLSearchParams({ name, count: "1", language: "en", format: "json" })}`;

const round = (value) => (Number.isFinite(Number(value)) ? Math.round(Number(value)) : null);

// Open-Meteo returns one object for one location and an array for several.
export const pickWeatherLines = (data, cities, unit) => {
  const results = Array.isArray(data) ? data : [data];
  return cities.map((place, index) => {
    const result = results[index];
    const temperature = round(result?.current?.temperature_2m);
    if (temperature === null) return null;
    const summary = describeWeatherCode(result.current.weather_code);
    const high = round(result.daily?.temperature_2m_max?.[0]);
    const low = round(result.daily?.temperature_2m_min?.[0]);
    const range = high !== null && low !== null ? ` · high ${high}° / low ${low}°` : "";
    return {
      topic: "weather",
      text: `${place.name}: ${temperature}°${unit}${summary ? `, ${summary}` : ""}${range}`,
      source: "Open-Meteo",
      link: "",
      publishedAt: null,
    };
  }).filter(Boolean);
};

// Mix topics so the ticker does not show eight headlines of one kind in a row.
export const interleaveByTopic = (groups) => {
  const lists = groups.filter((list) => list.length).map((list) => [...list]);
  const mixed = [];
  while (lists.some((list) => list.length)) {
    for (const list of lists) if (list.length) mixed.push(list.shift());
  }
  return mixed;
};

export const createNewsTickerFeed = ({ fetchImpl = globalThis.fetch, now = () => Date.now(), log } = {}) => {
  const cache = new Map();

  const cached = (key, ttlMs, load) => {
    const entry = cache.get(key);
    if (entry && now() < entry.expiresAt) return Promise.resolve(entry.value);
    if (entry?.inFlight) return entry.inFlight;
    const inFlight = load().then((value) => {
      cache.set(key, { value, expiresAt: now() + ttlMs });
      return value;
    }).catch((error) => {
      log?.warn?.("news ticker request failed", { url: key.split("?")[0], error: String(error?.message || error) });
      // Keep serving the last good value, and wait before trying that source again.
      const value = entry?.value ?? null;
      cache.set(key, { value, expiresAt: now() + FAILURE_BACKOFF_MS });
      return value;
    });
    cache.set(key, { ...entry, expiresAt: 0, inFlight });
    if (cache.size > MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value);
    return inFlight;
  };

  const fetchUpstream = async (url, accept) => {
    const response = await fetchImpl(url, {
      headers: { Accept: accept, "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return accept.includes("json") ? response.json() : response.text();
  };

  // The cache holds every parsed item for a URL; the outlet filter runs per request.
  const loadFeed = (url, topic) =>
    cached(url, NEWS_TTL_MS, async () => parseNewsRss(await fetchUpstream(url, "application/rss+xml, application/xml"), topic));
  const loadHeadlines = async ({ topic, urls, allowedSites }, company) => {
    const items = (await Promise.all(urls.map((url) => loadFeed(url, topic)))).flatMap((list) => list || []);
    return pickAllowedHeadlines(items, allowedSites, { topic, company });
  };

  const geocode = (area) => cached(openMeteoGeocodeUrl(area), GEOCODE_TTL_MS, async () => {
    const place = (await fetchUpstream(openMeteoGeocodeUrl(area), "application/json"))?.results?.[0];
    if (!place || !Number.isFinite(place.latitude) || !Number.isFinite(place.longitude)) return null;
    const name = [place.name, place.admin1 && place.admin1 !== place.name ? place.admin1 : ""].filter(Boolean).join(", ");
    return { name, state: place.admin1 || "", latitude: place.latitude, longitude: place.longitude };
  });

  const loadConditions = async ({ area, region, unit }) => {
    const local = area ? await geocode(area) : null;
    const cities = local ? [local] : region.cities;
    const url = openMeteoForecastUrl(cities, unit);
    return (await cached(url, WEATHER_TTL_MS, async () =>
      pickWeatherLines(await fetchUpstream(url, "application/json"), cities, unit))) || [];
  };

  const getItems = async (query) => {
    const request = sanitizeNewsTickerRequest(query);
    if (!request.topics.length) return { items: [], region: request.region.id, fetchedAt: null };
    // A typed area may be a postcode, which finds no news: search weather news by its state or province.
    const local = request.area && request.topics.includes("weather") ? await geocode(request.area) : null;
    const queries = buildNewsQueries({ ...request, areaPlace: local?.state || local?.name || "" });
    const [conditions, ...headlineGroups] = await Promise.all([
      request.topics.includes("weather") ? loadConditions(request) : Promise.resolve([]),
      ...queries.map((entry) => loadHeadlines(entry, request.company)),
    ]);
    // Conditions lead the weather group rather than the whole ticker, so it opens on a headline and
    // weather takes its turn with the other topics.
    const groups = queries.map(({ topic }, i) =>
      (topic === "weather" ? [...conditions, ...headlineGroups[i]] : headlineGroups[i]));
    return {
      items: interleaveByTopic(groups),
      region: request.region.id,
      fetchedAt: new Date(now()).toISOString(),
    };
  };

  return { getItems };
};
