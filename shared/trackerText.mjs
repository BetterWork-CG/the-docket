// Text helpers for the personal tracker, shared by the server (reports, export) and the UI.

export const formatAmount = (value) => {
  const n = Math.round((Number(value) || 0) * 100) / 100;
  return String(n);
};

export const shortUnit = (unit) => (String(unit || "").toLowerCase() === "hours" ? "h" : String(unit || ""));

const unitOf = (row) => row?.category?.unit || "hours";

export const statusLabel = (row) => {
  const unit = unitOf(row);
  const amount = (value) => `${formatAmount(Math.abs(value))} ${unit}`;
  switch (row?.status) {
    case "met": return "Met";
    case "on_track": return "On track";
    case "behind": return `Behind pace by ${amount(row.delta)}`;
    case "missed": return `Missed by ${amount(row.delta)}`;
    case "within": return `Within allowance, ${amount(row.delta)} left`;
    case "ahead_of_pace": return `Using it faster than an even pace, ${amount(row.delta)} left`;
    case "over_limit": return `Over limit by ${amount(row.delta)}`;
    case "not_started": return "Not started";
    default: return "No goal set";
  }
};

export const goalLabel = (row) => {
  const category = row?.category || {};
  if (!row?.hasGoal) return "No goal";
  const kind = category.goalType === "limit" ? "at most" : "at least";
  return `${kind} ${formatAmount(category.goalAmount)} ${unitOf(row)}, ${category.periodStart} to ${category.periodEnd}`;
};

export const progressLabel = (row) => (row?.hasGoal
  ? `${formatAmount(row.periodTotal)} of ${formatAmount(row.goalAmount)} ${unitOf(row)}`
  : `${formatAmount(row?.yearTotal)} ${unitOf(row)} this year`);

const ONE_LINER_SUFFIX = { behind: "behind pace", missed: "missed", over_limit: "over limit", met: "met" };

export const oneLiner = (summary = []) => summary
  .filter((row) => row.hasGoal && !row.category?.archived)
  .map((row) => {
    const text = `${row.category.name} ${formatAmount(row.periodTotal)} of ${formatAmount(row.goalAmount)} ${shortUnit(unitOf(row))}`.trim();
    const suffix = ONE_LINER_SUFFIX[row.status];
    return suffix ? `${text}, ${suffix}` : text;
  })
  .join(" · ");

export const ENTRY_LIMIT_PER_CATEGORY = 50;

export const formatTrackerText = (summary = [], entries = [], { title = "My Tracker", from = "", to = "" } = {}) => {
  const lines = [`## ${title}`];
  if (from || to) lines.push(`Entries from ${from || "the start"} to ${to || "today"}.`);
  if (!summary.length) {
    lines.push("", "No tracked categories.");
    return lines.join("\n");
  }
  for (const row of summary) {
    const unit = unitOf(row);
    lines.push("", `### ${row.category.name}`);
    lines.push(`- Goal: ${goalLabel(row)}`);
    lines.push(`- Progress: ${progressLabel(row)} · ${statusLabel(row)}`);
    const mine = entries
      .filter((entry) => entry.categoryId === row.category.id)
      .sort((a, b) => a.entryDate.localeCompare(b.entryDate));
    if (!mine.length) {
      lines.push("- Entries: none in this range");
      continue;
    }
    lines.push("- Entries:");
    for (const entry of mine.slice(0, ENTRY_LIMIT_PER_CATEGORY)) {
      lines.push(`  - ${entry.entryDate}: ${formatAmount(entry.amount)} ${unit}${entry.note ? ` (${entry.note})` : ""}`);
    }
    if (mine.length > ENTRY_LIMIT_PER_CATEGORY) {
      lines.push(`  - …and ${mine.length - ENTRY_LIMIT_PER_CATEGORY} more`);
    }
  }
  return lines.join("\n");
};

const shiftIsoDate = (iso, { days = 0, months = 0 }) => {
  const [y, m, d] = iso.split("-").map(Number);
  if (months) {
    const target = new Date(Date.UTC(y, m - 1 - months, 1));
    const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
    target.setUTCDate(Math.min(d, lastDay));
    return target.toISOString().slice(0, 10);
  }
  return new Date(Date.UTC(y, m - 1, d - days)).toISOString().slice(0, 10);
};

const PWB_MONTHS = { quarterly: 3, mid_year: 6, yearly: 12 };

export const reportWindow = (reportType, pwbPeriod, today) => {
  if (reportType === "pwb") return { from: shiftIsoDate(today, { months: PWB_MONTHS[pwbPeriod] || 3 }), to: today };
  // 14 days including today.
  return { from: shiftIsoDate(today, { days: 13 }), to: today };
};
