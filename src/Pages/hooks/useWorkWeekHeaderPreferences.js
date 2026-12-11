import { usePersistedState } from "./usePersistedState.js";
import {
  DEFAULT_NEWS_TICKER_REGION,
  NEWS_TICKER_REGIONS,
  NEWS_TICKER_SOURCES,
  DEFAULT_NEWS_TICKER_SOURCE,
  NEWS_TICKER_TOPIC_IDS,
  MAX_COMPANY_NAME_LENGTH,
  MAX_LOCAL_AREA_LENGTH,
} from "../../../shared/newsTickerRegions.mjs";

export const WORK_WEEK_HEADER_PREFS_KEY = "workWeekTasksHeaderPreferences";

export const MENTION_LOOKBACK_OPTIONS = [7, 14, 30, 90];

export const TICKER_MODES = ["jokes", "news"];
export const NEWS_TEMPERATURE_UNITS = ["auto", "F", "C"];
const DEFAULT_NEWS_TOPICS = ["company", "telecom", "ai", "weather"];

const DEFAULT_HEADER_PREFS = {
  showJokeTicker: true,
  showUpcomingDueBanner: false,
  showMentionsBanner: true,
  mentionsBannerOpen: true,
  mentionLookbackDays: 14,
  showSeenMentions: false,
  tickerMode: "jokes",
  newsTopics: DEFAULT_NEWS_TOPICS,
  newsCompany: "",
  newsRegion: DEFAULT_NEWS_TICKER_REGION,
  newsArea: "",
  newsUnit: "auto",
  newsSources: DEFAULT_NEWS_TICKER_SOURCE,
};

export const sanitizeHeaderPreferences = (value) => ({
  showJokeTicker: value?.showJokeTicker !== false,
  showUpcomingDueBanner: value?.showUpcomingDueBanner === true,
  showMentionsBanner: value?.showMentionsBanner !== false,
  mentionsBannerOpen: value?.mentionsBannerOpen !== false,
  mentionLookbackDays: MENTION_LOOKBACK_OPTIONS.includes(Number(value?.mentionLookbackDays))
    ? Number(value.mentionLookbackDays)
    : 14,
  showSeenMentions: value?.showSeenMentions === true,
  tickerMode: TICKER_MODES.includes(value?.tickerMode) ? value.tickerMode : "jokes",
  newsTopics: Array.isArray(value?.newsTopics)
    ? NEWS_TICKER_TOPIC_IDS.filter((topic) => value.newsTopics.includes(topic))
    : DEFAULT_NEWS_TOPICS,
  // Company and area stay in this device's local settings; they are sent only to the local API server.
  newsCompany: String(value?.newsCompany || "").slice(0, MAX_COMPANY_NAME_LENGTH),
  newsRegion: NEWS_TICKER_REGIONS.some((region) => region.id === value?.newsRegion)
    ? value.newsRegion
    : DEFAULT_NEWS_TICKER_REGION,
  newsArea: String(value?.newsArea || "").slice(0, MAX_LOCAL_AREA_LENGTH),
  newsUnit: NEWS_TEMPERATURE_UNITS.includes(value?.newsUnit) ? value.newsUnit : "auto",
  newsSources: NEWS_TICKER_SOURCES.some((source) => source.id === value?.newsSources) ? value.newsSources : DEFAULT_NEWS_TICKER_SOURCE,
});

export const useWorkWeekHeaderPreferences = () =>
  usePersistedState(WORK_WEEK_HEADER_PREFS_KEY, DEFAULT_HEADER_PREFS, {
    sanitize: sanitizeHeaderPreferences,
  });
