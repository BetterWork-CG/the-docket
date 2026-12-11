// Regions for the news ticker's weather picker, shared by the server feed and the Settings UI.
// edition: a Google News English edition (gl / ceid) when the country has one, else the US edition with
// the region name added to the search. cities: where Open-Meteo current conditions come from.
// unit: default temperature unit for the region.

const city = (name, latitude, longitude) => ({ name, latitude, longitude });

export const NEWS_TICKER_REGIONS = [
  { id: "world", label: "Worldwide", group: "Worldwide", unit: "C", cities: [
    city("New York", 40.71, -74.01), city("London", 51.51, -0.13), city("Tokyo", 35.68, 139.69),
  ] },

  { id: "north-america", label: "North America", group: "Continents", unit: "F", cities: [
    city("New York", 40.71, -74.01), city("Chicago", 41.88, -87.63), city("Los Angeles", 34.05, -118.24),
  ] },
  { id: "south-america", label: "South America", group: "Continents", unit: "C", cities: [
    city("São Paulo", -23.55, -46.63), city("Buenos Aires", -34.6, -58.38), city("Bogotá", 4.71, -74.07),
  ] },
  { id: "europe", label: "Europe", group: "Continents", unit: "C", cities: [
    city("London", 51.51, -0.13), city("Paris", 48.86, 2.35), city("Berlin", 52.52, 13.41),
  ] },
  { id: "africa", label: "Africa", group: "Continents", unit: "C", cities: [
    city("Lagos", 6.52, 3.38), city("Nairobi", -1.29, 36.82), city("Johannesburg", -26.2, 28.05),
  ] },
  { id: "asia", label: "Asia", group: "Continents", unit: "C", cities: [
    city("Tokyo", 35.68, 139.69), city("Mumbai", 19.08, 72.88), city("Singapore", 1.35, 103.82),
  ] },
  { id: "oceania", label: "Oceania", group: "Continents", unit: "C", cities: [
    city("Sydney", -33.87, 151.21), city("Melbourne", -37.81, 144.96), city("Auckland", -36.85, 174.76),
  ] },

  { id: "us", label: "United States", group: "Countries", unit: "F", edition: "US", cities: [
    city("New York", 40.71, -74.01), city("Chicago", 41.88, -87.63), city("Los Angeles", 34.05, -118.24),
  ] },
  { id: "ca", label: "Canada", group: "Countries", unit: "C", edition: "CA", cities: [
    city("Toronto", 43.65, -79.38), city("Vancouver", 49.28, -123.12),
  ] },
  { id: "mx", label: "Mexico", group: "Countries", unit: "C", cities: [city("Mexico City", 19.43, -99.13)] },
  { id: "br", label: "Brazil", group: "Countries", unit: "C", cities: [city("São Paulo", -23.55, -46.63)] },
  { id: "gb", label: "United Kingdom", group: "Countries", unit: "C", edition: "GB", cities: [
    city("London", 51.51, -0.13), city("Manchester", 53.48, -2.24),
  ] },
  { id: "ie", label: "Ireland", group: "Countries", unit: "C", edition: "IE", cities: [city("Dublin", 53.35, -6.26)] },
  { id: "de", label: "Germany", group: "Countries", unit: "C", cities: [city("Berlin", 52.52, 13.41)] },
  { id: "fr", label: "France", group: "Countries", unit: "C", cities: [city("Paris", 48.86, 2.35)] },
  { id: "es", label: "Spain", group: "Countries", unit: "C", cities: [city("Madrid", 40.42, -3.7)] },
  { id: "it", label: "Italy", group: "Countries", unit: "C", cities: [city("Rome", 41.9, 12.5)] },
  { id: "nl", label: "Netherlands", group: "Countries", unit: "C", cities: [city("Amsterdam", 52.37, 4.9)] },
  { id: "za", label: "South Africa", group: "Countries", unit: "C", edition: "ZA", cities: [city("Johannesburg", -26.2, 28.05)] },
  { id: "ng", label: "Nigeria", group: "Countries", unit: "C", edition: "NG", cities: [city("Lagos", 6.52, 3.38)] },
  { id: "ke", label: "Kenya", group: "Countries", unit: "C", edition: "KE", cities: [city("Nairobi", -1.29, 36.82)] },
  { id: "in", label: "India", group: "Countries", unit: "C", edition: "IN", cities: [
    city("Mumbai", 19.08, 72.88), city("Delhi", 28.61, 77.21), city("Bengaluru", 12.97, 77.59),
  ] },
  { id: "ph", label: "Philippines", group: "Countries", unit: "C", edition: "PH", cities: [city("Manila", 14.6, 120.98)] },
  { id: "sg", label: "Singapore", group: "Countries", unit: "C", edition: "SG", cities: [city("Singapore", 1.35, 103.82)] },
  { id: "jp", label: "Japan", group: "Countries", unit: "C", cities: [city("Tokyo", 35.68, 139.69)] },
  { id: "au", label: "Australia", group: "Countries", unit: "C", edition: "AU", cities: [
    city("Sydney", -33.87, 151.21), city("Melbourne", -37.81, 144.96),
  ] },
  { id: "nz", label: "New Zealand", group: "Countries", unit: "C", edition: "NZ", cities: [city("Auckland", -36.85, 174.76)] },
];

export const DEFAULT_NEWS_TICKER_REGION = "us";

const REGIONS_BY_ID = new Map(NEWS_TICKER_REGIONS.map((region) => [region.id, region]));

export const findNewsTickerRegion = (id) => REGIONS_BY_ID.get(id) || REGIONS_BY_ID.get(DEFAULT_NEWS_TICKER_REGION);

export const NEWS_TICKER_TOPICS = [
  { id: "company", label: "My company" },
  { id: "telecom", label: "Telecom" },
  { id: "ai", label: "AI" },
  { id: "weather", label: "Weather" },
];

export const NEWS_TICKER_TOPIC_IDS = NEWS_TICKER_TOPICS.map((topic) => topic.id);

export const MAX_COMPANY_NAME_LENGTH = 80;
export const MAX_LOCAL_AREA_LENGTH = 80;

// Which outlets headlines may come from. Each list is checked against every headline's publisher (the
// RSS <source url>), not put in the search as site: terms: once a Google News query contains site:
// terms it stops matching the topic words, so the results were off-topic. "Trusted" (the default)
// is a fixed allowlist chosen for factual reliability, not politics: wire services and outlets that
// independent raters (Ad Fontes Media, Media Bias/Fact Check) score as high-factual with a minimal or
// center bias, plus established trade press for telecom and AI. No filter can promise zero errors.
// Per G (2026-12-10): no right-leaning or strongly left-leaning outlets, and no unfiltered option.
const WIRE_SITES = ["apnews.com", "reuters.com"];
const TRUSTED_GENERAL_SITES = [...WIRE_SITES, "bbc.com", "bloomberg.com", "axios.com"];
const TRUSTED_TOPIC_SITES = {
  telecom: ["lightreading.com", "fierce-network.com", "rcrwireless.com"],
  ai: ["technologyreview.com", "spectrum.ieee.org", "arstechnica.com"],
};

export const NEWS_TICKER_SOURCES = [
  { id: "trusted", label: "Trusted outlets (wire services, BBC, Bloomberg, Axios, trade press)", sites: TRUSTED_GENERAL_SITES, topicSites: TRUSTED_TOPIC_SITES },
  { id: "wire", label: "Wire services only (AP + Reuters)", sites: WIRE_SITES },
  { id: "ap", label: "AP only", sites: ["apnews.com"] },
];

export const DEFAULT_NEWS_TICKER_SOURCE = "trusted";

export const findNewsTickerSource = (id) =>
  NEWS_TICKER_SOURCES.find((source) => source.id === id)
  || NEWS_TICKER_SOURCES.find((source) => source.id === DEFAULT_NEWS_TICKER_SOURCE);

// The outlets allowed for one topic: the source's general list plus any trade press for that topic.
export const newsSourceSites = (source, topic) => [...source.sites, ...(source.topicSites?.[topic] || [])];

// True when a publisher URL's host is one of the sites or a subdomain of one (www.reuters.com is
// reuters.com; notreuters.com and reuters.com.example.net are not).
export const isAllowedPublisher = (publisherUrl, sites) => {
  let host;
  try {
    host = new URL(publisherUrl).hostname.toLowerCase();
  } catch {
    return false;
  }
  return Boolean(host) && sites.some((site) => host === site || host.endsWith(`.${site}`));
};
