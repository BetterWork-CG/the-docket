import { usePersistedState } from "./usePersistedState.js";

export const WORK_WEEK_HEADER_PREFS_KEY = "workWeekTasksHeaderPreferences";

export const MENTION_LOOKBACK_OPTIONS = [7, 14, 30, 90];

const DEFAULT_HEADER_PREFS = {
  showJokeTicker: true,
  showUpcomingDueBanner: false,
  showMentionsBanner: true,
  mentionsBannerOpen: true,
  mentionLookbackDays: 14,
  showSeenMentions: false,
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
});

export const useWorkWeekHeaderPreferences = () =>
  usePersistedState(WORK_WEEK_HEADER_PREFS_KEY, DEFAULT_HEADER_PREFS, {
    sanitize: sanitizeHeaderPreferences,
  });
