import { isIsoDate, localToday } from "./personalTracker.mjs";
import { statusLabel } from "../../shared/trackerText.mjs";

// Personal goals (with success criteria) and the "About me" profile. Both live in the
// site-independent personal database next to To-Dos and My Tracker, and feed the
// 1:1 Prep / PWB Review prompts.

const TITLE_MAX = 200;
const CRITERIA_MAX = 2000;
const CATEGORY_MAX = 60;
const LINKS_MAX = 50;
const JIRA_KEY = /^[A-Z][A-Z0-9_]*-\d+$/;
const LINK_TYPES = new Set(["tracker_category", "jira_issue"]);
const PROFILE_KEY = "about_me";
export const PROFILE_FIELDS = Object.freeze({
  role: 120,
  level: 60,
  team: 120,
  focus: 1000,
  growingToward: 1000,
});

const badRequest = (message) => Object.assign(new Error(message), { status: 400 });
const notFound = (message) => Object.assign(new Error(message), { status: 404 });
const has = (input, key) => Object.prototype.hasOwnProperty.call(input, key);

const normalizeJiraKey = (value) => String(value || "").trim().toUpperCase();

export const validateGoalLinks = (links) => {
  if (links === undefined || links === null) return [];
  if (!Array.isArray(links)) throw badRequest("Links must be a list.");
  if (links.length > LINKS_MAX) throw badRequest(`A goal can have at most ${LINKS_MAX} links.`);
  const seen = new Set();
  const out = [];
  for (const link of links) {
    const type = String(link?.type || "");
    if (!LINK_TYPES.has(type)) throw badRequest("Link type must be tracker_category or jira_issue.");
    let ref;
    if (type === "tracker_category") {
      const id = Number(link.ref);
      if (!Number.isInteger(id) || id < 1) throw badRequest("Tracker link must name a tracker item.");
      ref = String(id);
    } else {
      ref = normalizeJiraKey(link.ref);
      if (!JIRA_KEY.test(ref)) throw badRequest(`"${String(link.ref || "").trim()}" is not a Jira issue key (for example ABC-123).`);
    }
    const id = `${type}:${ref}`;
    if (!seen.has(id)) { seen.add(id); out.push({ type, ref }); }
  }
  return out;
};

export const validateGoalInput = (input = {}, { partial = false } = {}) => {
  if (!input || typeof input !== "object") throw badRequest("Goal details are required.");
  const out = {};
  if (!partial || has(input, "title")) {
    const title = String(input.title ?? "").trim();
    if (!title) throw badRequest("Goal is required.");
    if (title.length > TITLE_MAX) throw badRequest(`Goal must be ${TITLE_MAX} characters or fewer.`);
    out.title = title;
  }
  if (!partial || has(input, "criteria")) {
    const criteria = String(input.criteria ?? "").trim();
    if (criteria.length > CRITERIA_MAX) throw badRequest(`Success criteria must be ${CRITERIA_MAX} characters or fewer.`);
    out.criteria = criteria;
  }
  if (!partial || has(input, "category")) {
    out.category = String(input.category ?? "").trim().slice(0, CATEGORY_MAX);
  }
  for (const key of ["periodStart", "periodEnd"]) {
    if (!partial || has(input, key)) {
      const raw = input[key];
      if (raw === null || raw === undefined || raw === "") out[key] = null;
      else if (!isIsoDate(raw)) throw badRequest("Goal dates must be YYYY-MM-DD.");
      else out[key] = raw;
    }
  }
  const start = out.periodStart;
  const end = out.periodEnd;
  if (start && end && start > end) throw badRequest("The goal's start date must be on or before its end date.");
  if (has(input, "archived")) out.archived = input.archived ? 1 : 0;
  if (has(input, "sortOrder")) out.sortOrder = Number.isInteger(input.sortOrder) ? input.sortOrder : 0;
  if (!partial || has(input, "links")) out.links = validateGoalLinks(input.links);
  return out;
};

const linksByGoal = (db) => {
  const map = new Map();
  for (const row of db.prepare("SELECT goal_id, link_type, ref FROM personal_goal_links ORDER BY link_type, ref").all()) {
    if (!map.has(row.goal_id)) map.set(row.goal_id, []);
    map.get(row.goal_id).push({ type: row.link_type, ref: row.ref });
  }
  return map;
};

export const mapGoal = (row, links = []) => ({
  id: row.id,
  title: row.title,
  criteria: row.criteria || "",
  category: row.category || "",
  periodStart: row.period_start || "",
  periodEnd: row.period_end || "",
  archived: Boolean(row.archived),
  sortOrder: row.sort_order,
  links,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const getGoalRow = (db, id) => db.prepare("SELECT * FROM personal_goals WHERE id = ?").get(id);

export const listGoals = (db, { includeArchived = false } = {}) => {
  const links = linksByGoal(db);
  return db.prepare(`SELECT * FROM personal_goals ${includeArchived ? "" : "WHERE archived = 0"}
    ORDER BY archived ASC, sort_order ASC, id ASC`).all()
    .map((row) => mapGoal(row, links.get(row.id) || []));
};

export const getGoal = (db, id) => {
  const row = getGoalRow(db, id);
  if (!row) throw notFound("Goal not found.");
  return mapGoal(row, linksByGoal(db).get(id) || []);
};

const assertTrackerLinksExist = (db, links) => {
  const check = db.prepare("SELECT id FROM tracker_categories WHERE id = ?");
  for (const link of links) {
    if (link.type === "tracker_category" && !check.get(Number(link.ref))) {
      throw badRequest("A linked tracker item no longer exists. Refresh and try again.");
    }
  }
};

const replaceLinks = (db, goalId, links) => {
  db.prepare("DELETE FROM personal_goal_links WHERE goal_id = ?").run(goalId);
  const insert = db.prepare("INSERT INTO personal_goal_links (goal_id, link_type, ref) VALUES (?, ?, ?)");
  for (const link of links) insert.run(goalId, link.type, link.ref);
};

export const createGoal = (db, input) => {
  const value = validateGoalInput(input);
  assertTrackerLinksExist(db, value.links);
  return db.transaction(() => {
    const nextOrder = db.prepare("SELECT COALESCE(MAX(sort_order), -1) + 1 AS n FROM personal_goals").get().n;
    const row = db.prepare(`INSERT INTO personal_goals (title, criteria, category, period_start, period_end, sort_order)
      VALUES (@title, @criteria, @category, @periodStart, @periodEnd, @sortOrder) RETURNING *`)
      .get({ ...value, sortOrder: value.sortOrder ?? nextOrder });
    replaceLinks(db, row.id, value.links);
    return getGoal(db, row.id);
  })();
};

export const updateGoal = (db, id, patch) => {
  const current = getGoalRow(db, id);
  if (!current) throw notFound("Goal not found.");
  const change = validateGoalInput(patch, { partial: true });
  const merged = { ...mapGoal(current), ...change };
  if (merged.periodStart && merged.periodEnd && merged.periodStart > merged.periodEnd) {
    throw badRequest("The goal's start date must be on or before its end date.");
  }
  if (change.links) assertTrackerLinksExist(db, change.links);
  return db.transaction(() => {
    db.prepare(`UPDATE personal_goals SET title = @title, criteria = @criteria, category = @category,
      period_start = @periodStart, period_end = @periodEnd, archived = @archived, sort_order = @sortOrder,
      updated_at = CURRENT_TIMESTAMP WHERE id = @id`).run({
      id,
      title: merged.title,
      criteria: merged.criteria,
      category: merged.category,
      periodStart: merged.periodStart || null,
      periodEnd: merged.periodEnd || null,
      archived: merged.archived === true || merged.archived === 1 ? 1 : 0,
      sortOrder: merged.sortOrder,
    });
    if (change.links) replaceLinks(db, id, change.links);
    return getGoal(db, id);
  })();
};

export const deleteGoal = (db, id) => {
  if (!getGoalRow(db, id)) throw notFound("Goal not found.");
  db.transaction(() => {
    db.prepare("DELETE FROM personal_goal_links WHERE goal_id = ?").run(id);
    // Praise tagged to the goal keeps its entry; only the tag is dropped.
    db.prepare("UPDATE praise_entries SET goal_id = NULL WHERE goal_id = ?").run(id);
    db.prepare("DELETE FROM personal_goals WHERE id = ?").run(id);
  })();
};

// ── About me ──────────────────────────────────────────────────────────────────

export const validateProfileInput = (input = {}) => {
  if (!input || typeof input !== "object") throw badRequest("Profile details are required.");
  const out = {};
  for (const [key, max] of Object.entries(PROFILE_FIELDS)) {
    const value = String(input[key] ?? "").trim();
    if (value.length > max) throw badRequest(`${key} must be ${max} characters or fewer.`);
    out[key] = value;
  }
  return out;
};

export const getProfile = (db) => {
  const row = db.prepare("SELECT value FROM tracker_meta WHERE key = ?").get(PROFILE_KEY);
  let parsed = {};
  try { parsed = row ? JSON.parse(row.value) : {}; } catch { parsed = {}; }
  const out = {};
  for (const key of Object.keys(PROFILE_FIELDS)) out[key] = String(parsed?.[key] || "");
  return out;
};

export const saveProfile = (db, input) => {
  const value = validateProfileInput(input);
  db.prepare(`INSERT INTO tracker_meta (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(PROFILE_KEY, JSON.stringify(value));
  return value;
};

export const isProfileEmpty = (profile) => Object.keys(PROFILE_FIELDS).every((key) => !String(profile?.[key] || "").trim());

// ── Report text ───────────────────────────────────────────────────────────────

export const formatProfileForReport = (profile) => {
  if (!profile || isProfileEmpty(profile)) return "";
  const lines = [];
  if (profile.role) lines.push(`- Role: ${profile.role}`);
  if (profile.level) lines.push(`- Level: ${profile.level}`);
  if (profile.team) lines.push(`- Team: ${profile.team}`);
  if (profile.focus) lines.push(`- What I work on: ${profile.focus}`);
  if (profile.growingToward) lines.push(`- What I'm growing toward: ${profile.growingToward}`);
  return lines.join("\n");
};

const criteriaLines = (criteria) => String(criteria || "")
  .split(/\r?\n/)
  .map((line) => line.replace(/^\s*[-*•]\s*/, "").trim())
  .filter(Boolean);

const formatAmount = (value) => String(Math.round((Number(value) || 0) * 100) / 100);

/**
 * Goals as prompt text. `trackerSummary` (from getTrackerSummary) lets linked tracker
 * items show their progress; it is only passed when the user ticked "Include My Tracker".
 */
export const formatGoalsForReport = (goals, { trackerSummary = null } = {}) => {
  const list = Array.isArray(goals) ? goals : [];
  if (!list.length) return "";
  const trackerById = new Map((trackerSummary || []).map((row) => [String(row.category.id), row]));
  return list.map((goal, index) => {
    const lines = [`${index + 1}. ${goal.title}${goal.category ? ` (${goal.category})` : ""}`];
    if (goal.periodStart || goal.periodEnd) {
      lines.push(`   - Period: ${goal.periodStart || "open"} to ${goal.periodEnd || "open"}`);
    }
    const criteria = criteriaLines(goal.criteria);
    if (criteria.length) {
      lines.push("   - Success criteria:");
      for (const item of criteria) lines.push(`     - ${item}`);
    } else {
      lines.push("   - Success criteria: none given");
    }
    const issueKeys = (goal.links || []).filter((link) => link.type === "jira_issue").map((link) => link.ref);
    if (issueKeys.length) lines.push(`   - Linked Jira issues: ${issueKeys.join(", ")}`);
    const trackerLinks = (goal.links || []).filter((link) => link.type === "tracker_category");
    for (const link of trackerLinks) {
      const row = trackerById.get(String(link.ref));
      if (!row) continue;
      const { category } = row;
      const total = formatAmount(row.hasGoal ? row.periodTotal : row.yearTotal);
      const target = row.hasGoal && row.goalAmount ? ` of ${formatAmount(row.goalAmount)}` : "";
      const status = row.hasGoal ? statusLabel(row) : "";
      lines.push(`   - Linked tracker item: ${category.name}: ${total}${target} ${category.unit}${status ? ` (${status})` : ""}`);
    }
    return lines.join("\n");
  }).join("\n");
};

/** Active (not archived) goals, filtered to `ids` when given. */
export const selectGoalsForReport = (db, { ids = null } = {}) => {
  const goals = listGoals(db);
  if (!Array.isArray(ids)) return goals;
  const wanted = new Set(ids.map(Number));
  return goals.filter((goal) => wanted.has(goal.id));
};

export const defaultGoalPeriod = (today = localToday()) => {
  const year = today.slice(0, 4);
  return { periodStart: `${year}-01-01`, periodEnd: `${year}-12-31` };
};
