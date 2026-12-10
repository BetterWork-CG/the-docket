import { formatTrackerText, reportWindow } from "../../shared/trackerText.mjs";

// Personal tracker: categories (with optional goals) and dated entries, stored in the
// site-independent personal database next to To-Dos.

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const GOAL_TYPES = new Set(["none", "minimum", "limit"]);
const NAME_MAX = 80;
const UNIT_MAX = 30;
const NOTE_MAX = 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;

const badRequest = (message) => Object.assign(new Error(message), { status: 400 });
const notFound = (message) => Object.assign(new Error(message), { status: 404 });

export const isIsoDate = (value) => {
  if (typeof value !== "string" || !ISO_DATE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

const dayNumber = (iso) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / DAY_MS);

export const localToday = (now = new Date()) => {
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

const hasUsableGoal = (category) => {
  const amount = Number(category.goal_amount);
  return category.goal_type !== "none"
    && GOAL_TYPES.has(category.goal_type)
    && category.goal_amount !== null && category.goal_amount !== undefined
    && Number.isFinite(amount) && amount > 0
    && isIsoDate(category.period_start) && isIsoDate(category.period_end)
    && category.period_start <= category.period_end;
};

export const computeCategoryStatus = (category, { periodTotal = 0, today = localToday() } = {}) => {
  const total = round2(periodTotal);
  if (!hasUsableGoal(category)) {
    return { hasGoal: false, goalAmount: null, periodTotal: total, expected: null, status: "none", delta: null, periodState: "none" };
  }
  const goal = Number(category.goal_amount);
  const start = dayNumber(category.period_start);
  const end = dayNumber(category.period_end);
  const now = dayNumber(today);
  const periodState = now < start ? "upcoming" : now > end ? "ended" : "active";
  const fraction = Math.min(1, Math.max(0, (now - start + 1) / (end - start + 1)));
  const expected = periodState === "upcoming" ? 0 : round2(goal * fraction);
  let status;
  let delta;
  if (category.goal_type === "minimum") {
    if (total >= goal) { status = "met"; delta = round2(total - goal); }
    else if (periodState === "ended") { status = "missed"; delta = round2(total - goal); }
    else if (periodState === "upcoming") { status = "not_started"; delta = 0; }
    else if (total >= expected) { status = "on_track"; delta = round2(total - expected); }
    else { status = "behind"; delta = round2(total - expected); }
  } else {
    if (total > goal) { status = "over_limit"; delta = round2(total - goal); }
    else if (periodState === "upcoming") { status = "not_started"; delta = 0; }
    else if (periodState === "active" && total > expected) { status = "ahead_of_pace"; delta = round2(goal - total); }
    else { status = "within"; delta = round2(goal - total); }
  }
  return { hasGoal: true, goalAmount: goal, periodTotal: total, expected, status, delta, periodState };
};

export const mapCategory = (row) => ({
  id: row.id,
  name: String(row.name || ""),
  unit: String(row.unit || "hours"),
  goalType: GOAL_TYPES.has(row.goal_type) ? row.goal_type : "none",
  goalAmount: row.goal_amount === null || row.goal_amount === undefined ? null : Number(row.goal_amount),
  periodStart: row.period_start || "",
  periodEnd: row.period_end || "",
  archived: Boolean(row.archived),
  sortOrder: Number(row.sort_order || 0),
});

export const mapEntry = (row) => ({
  id: row.id,
  categoryId: row.category_id,
  entryDate: String(row.entry_date || ""),
  amount: round2(row.amount),
  note: String(row.note || ""),
});

const toCategoryRow = (category) => ({
  goal_type: category.goalType,
  goal_amount: category.goalAmount,
  period_start: category.periodStart,
  period_end: category.periodEnd,
});

const has = (input, key) => Object.prototype.hasOwnProperty.call(input, key);

export const validateCategoryInput = (input = {}, { partial = false } = {}) => {
  if (!input || typeof input !== "object") throw badRequest("Category details are required.");
  const out = {};
  if (!partial || has(input, "name")) {
    const name = String(input.name ?? "").trim();
    if (!name) throw badRequest("Name is required.");
    if (name.length > NAME_MAX) throw badRequest(`Name must be ${NAME_MAX} characters or fewer.`);
    out.name = name;
  }
  if (!partial || has(input, "unit")) {
    const unit = String(input.unit ?? "hours").trim() || "hours";
    if (unit.length > UNIT_MAX) throw badRequest(`Unit must be ${UNIT_MAX} characters or fewer.`);
    out.unit = unit;
  }
  if (!partial || has(input, "goalType")) {
    const goalType = String(input.goalType ?? "none");
    if (!GOAL_TYPES.has(goalType)) throw badRequest("Goal must be none, minimum or limit.");
    out.goalType = goalType;
  }
  for (const key of ["goalAmount"]) {
    if (!partial || has(input, key)) {
      const raw = input[key];
      if (raw === null || raw === undefined || raw === "") out[key] = null;
      else {
        const amount = Number(raw);
        if (!Number.isFinite(amount) || amount <= 0) throw badRequest("Goal amount must be a number greater than 0.");
        out[key] = round2(amount);
      }
    }
  }
  for (const key of ["periodStart", "periodEnd"]) {
    if (!partial || has(input, key)) {
      const raw = input[key];
      if (raw === null || raw === undefined || raw === "") out[key] = null;
      else if (!isIsoDate(raw)) throw badRequest("Period dates must be YYYY-MM-DD.");
      else out[key] = raw;
    }
  }
  if (has(input, "archived")) out.archived = input.archived ? 1 : 0;
  if (has(input, "sortOrder")) out.sortOrder = Number.isInteger(input.sortOrder) ? input.sortOrder : 0;
  return out;
};

export const validateEntryInput = (input = {}, { partial = false } = {}) => {
  if (!input || typeof input !== "object") throw badRequest("Entry details are required.");
  const out = {};
  if (!partial || has(input, "categoryId")) {
    const categoryId = Number(input.categoryId);
    if (!Number.isInteger(categoryId) || categoryId < 1) throw badRequest("Choose a category.");
    out.categoryId = categoryId;
  }
  if (!partial || has(input, "entryDate")) {
    if (!isIsoDate(input.entryDate)) throw badRequest("Date must be YYYY-MM-DD.");
    out.entryDate = input.entryDate;
  }
  if (!partial || has(input, "amount")) {
    const raw = input.amount;
    const amount = typeof raw === "string" && raw.trim() === "" ? NaN : Number(raw);
    if (raw === null || raw === undefined || !Number.isFinite(amount) || amount <= 0) {
      throw badRequest("Amount must be a number greater than 0.");
    }
    out.amount = round2(amount);
  }
  if (!partial || has(input, "note")) {
    out.note = String(input.note ?? "").trim().slice(0, NOTE_MAX);
  }
  return out;
};

const CATEGORY_ORDER = "ORDER BY archived ASC, sort_order ASC, id ASC";

export const listCategories = (db, { includeArchived = false } = {}) => db
  .prepare(`SELECT * FROM tracker_categories ${includeArchived ? "" : "WHERE archived = 0"} ${CATEGORY_ORDER}`)
  .all()
  .map(mapCategory);

const getCategoryRow = (db, id) => db.prepare("SELECT * FROM tracker_categories WHERE id = ?").get(id);

const assertUniqueName = (db, name, exceptId = 0) => {
  const clash = db.prepare("SELECT id FROM tracker_categories WHERE name = ? COLLATE NOCASE AND id != ?").get(name, exceptId);
  if (clash) throw badRequest(`A category named "${name}" already exists.`);
};

export const createCategory = (db, input) => {
  const value = validateCategoryInput(input);
  assertUniqueName(db, value.name);
  const nextOrder = db.prepare("SELECT COALESCE(MAX(sort_order), -1) + 1 AS n FROM tracker_categories").get().n;
  const row = db.prepare(`INSERT INTO tracker_categories (name, unit, goal_type, goal_amount, period_start, period_end, sort_order)
    VALUES (@name, @unit, @goalType, @goalAmount, @periodStart, @periodEnd, @sortOrder) RETURNING *`)
    .get({ ...value, sortOrder: value.sortOrder ?? nextOrder });
  return mapCategory(row);
};

export const updateCategory = (db, id, patch) => {
  const current = getCategoryRow(db, id);
  if (!current) throw notFound("Category not found.");
  const value = { ...mapCategory(current), ...validateCategoryInput(patch, { partial: true }) };
  if (value.archived === true || value.archived === false) value.archived = value.archived ? 1 : 0;
  assertUniqueName(db, value.name, id);
  const row = db.prepare(`UPDATE tracker_categories SET name = @name, unit = @unit, goal_type = @goalType,
    goal_amount = @goalAmount, period_start = @periodStart, period_end = @periodEnd, archived = @archived,
    sort_order = @sortOrder, updated_at = CURRENT_TIMESTAMP WHERE id = @id RETURNING *`)
    .get({
      id,
      name: value.name,
      unit: value.unit,
      goalType: value.goalType,
      goalAmount: value.goalAmount,
      periodStart: value.periodStart || null,
      periodEnd: value.periodEnd || null,
      archived: value.archived,
      sortOrder: value.sortOrder,
    });
  return mapCategory(row);
};

export const deleteOrArchiveCategory = (db, id) => {
  if (!getCategoryRow(db, id)) throw notFound("Category not found.");
  const used = db.prepare("SELECT COUNT(*) AS n FROM tracker_entries WHERE category_id = ?").get(id).n;
  if (used > 0) {
    db.prepare("UPDATE tracker_categories SET archived = 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(id);
    return "archived";
  }
  db.prepare("DELETE FROM tracker_categories WHERE id = ?").run(id);
  return "deleted";
};

export const listEntries = (db, { from = "", to = "", categoryIds = [] } = {}) => {
  const where = [];
  const params = [];
  if (from) { where.push("entry_date >= ?"); params.push(from); }
  if (to) { where.push("entry_date <= ?"); params.push(to); }
  const ids = (categoryIds || []).map(Number).filter((n) => Number.isInteger(n) && n > 0);
  if (ids.length) { where.push(`category_id IN (${ids.map(() => "?").join(", ")})`); params.push(...ids); }
  return db.prepare(`SELECT * FROM tracker_entries ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
    ORDER BY entry_date DESC, id DESC`).all(...params).map(mapEntry);
};

const assertCategoryExists = (db, categoryId) => {
  if (!getCategoryRow(db, categoryId)) throw badRequest("That category does not exist.");
};

export const createEntry = (db, input) => {
  const value = validateEntryInput(input);
  assertCategoryExists(db, value.categoryId);
  const row = db.prepare(`INSERT INTO tracker_entries (category_id, entry_date, amount, note)
    VALUES (@categoryId, @entryDate, @amount, @note) RETURNING *`).get(value);
  return mapEntry(row);
};

export const updateEntry = (db, id, patch) => {
  const current = db.prepare("SELECT * FROM tracker_entries WHERE id = ?").get(id);
  if (!current) throw notFound("Entry not found.");
  const value = { ...mapEntry(current), ...validateEntryInput(patch, { partial: true }) };
  assertCategoryExists(db, value.categoryId);
  const row = db.prepare(`UPDATE tracker_entries SET category_id = @categoryId, entry_date = @entryDate,
    amount = @amount, note = @note, updated_at = CURRENT_TIMESTAMP WHERE id = @id RETURNING *`)
    .get({ ...value, id });
  return mapEntry(row);
};

export const deleteEntry = (db, id) => {
  const info = db.prepare("DELETE FROM tracker_entries WHERE id = ?").run(id);
  if (!info.changes) throw notFound("Entry not found.");
};

const sumBetween = (db, categoryId, from, to) => round2(db.prepare(
  "SELECT COALESCE(SUM(amount), 0) AS total FROM tracker_entries WHERE category_id = ? AND entry_date >= ? AND entry_date <= ?",
).get(categoryId, from, to).total);

export const getTrackerSummary = (db, { today = localToday(), includeArchived = false } = {}) => {
  const year = today.slice(0, 4);
  return listCategories(db, { includeArchived }).map((category) => {
    const row = toCategoryRow(category);
    const hasGoal = hasUsableGoal(row);
    const periodTotal = hasGoal ? sumBetween(db, category.id, category.periodStart, category.periodEnd) : 0;
    const allTimeTotal = sumBetween(db, category.id, "0000-01-01", "9999-12-31");
    const yearTotal = sumBetween(db, category.id, `${year}-01-01`, `${year}-12-31`);
    return {
      category,
      allTimeTotal,
      yearTotal,
      ...computeCategoryStatus(row, { periodTotal: hasGoal ? periodTotal : yearTotal, today }),
    };
  });
};

// Tracker context for 1:1 / PWB reports. Only called when the user ticks "Include My Tracker".
export const buildTrackerReportContext = (db, { reportType, pwbPeriod, today = localToday() } = {}) => {
  const { from, to } = reportWindow(reportType, pwbPeriod, today);
  const summary = getTrackerSummary(db, { today });
  const entries = listEntries(db, { from, to, categoryIds: summary.map((row) => row.category.id) });
  return formatTrackerText(summary, entries, { title: "Personal tracking", from, to });
};
