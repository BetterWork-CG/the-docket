// View helpers for My Tracker and the shared To-Do list.
export { formatAmount, goalLabel, oneLiner, progressLabel, statusLabel, formatTrackerText } from "../../shared/trackerText.mjs";

// Placeholders and rows from before the visibility setting existed count as shown.
export const isShownOnTaskManagement = (todo) => todo?.showOnTaskManagement !== false;

// Tone for a status, used for the progress bar colour.
export const statusTone = (status) => {
  if (status === "behind" || status === "missed" || status === "over_limit") return "warn";
  if (status === "met" || status === "on_track" || status === "within") return "good";
  if (status === "ahead_of_pace") return "caution";
  return "neutral";
};

export const progressPercent = (row) => {
  if (!row?.hasGoal || !row.goalAmount) return 0;
  return Math.max(0, Math.min(100, Math.round((row.periodTotal / row.goalAmount) * 100)));
};

export const startOfYear = (today) => `${today.slice(0, 4)}-01-01`;
export const endOfYear = (today) => `${today.slice(0, 4)}-12-31`;

export const localToday = (now = new Date()) => {
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};
