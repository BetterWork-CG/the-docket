import { isIsoDate } from "./personalTracker.mjs";

// Praise and feedback received (emails, chat messages, feedback, recognition awards).
// Stored in the site-independent personal database; used as evidence in 1:1 / PWB reports.

const TYPE_NAME_MAX = 60;
const FROM_MAX = 120;
const TEXT_MAX = 4000;
const LINK_MAX = 1000;

const badRequest = (message) => Object.assign(new Error(message), { status: 400 });
const notFound = (message) => Object.assign(new Error(message), { status: 404 });
const has = (input, key) => Object.prototype.hasOwnProperty.call(input, key);

// ── Types ─────────────────────────────────────────────────────────────────────

export const mapPraiseType = (row) => ({
  id: row.id,
  name: row.name,
  archived: Boolean(row.archived),
  sortOrder: row.sort_order,
});

export const listPraiseTypes = (db, { includeArchived = false } = {}) => db
  .prepare(`SELECT * FROM praise_types ${includeArchived ? "" : "WHERE archived = 0"} ORDER BY archived ASC, sort_order ASC, id ASC`)
  .all()
  .map(mapPraiseType);

const validateTypeName = (value) => {
  const name = String(value ?? "").trim();
  if (!name) throw badRequest("Type name is required.");
  if (name.length > TYPE_NAME_MAX) throw badRequest(`Type name must be ${TYPE_NAME_MAX} characters or fewer.`);
  return name;
};

const assertUniqueTypeName = (db, name, exceptId = 0) => {
  const clash = db.prepare("SELECT id FROM praise_types WHERE name = ? COLLATE NOCASE AND id != ?").get(name, exceptId);
  if (clash) throw badRequest(`A type called "${name}" already exists.`);
};

export const createPraiseType = (db, input = {}) => {
  const name = validateTypeName(input?.name);
  assertUniqueTypeName(db, name);
  const nextOrder = db.prepare("SELECT COALESCE(MAX(sort_order), -1) + 1 AS n FROM praise_types").get().n;
  return mapPraiseType(db.prepare("INSERT INTO praise_types (name, sort_order) VALUES (?, ?) RETURNING *").get(name, nextOrder));
};

export const updatePraiseType = (db, id, patch = {}) => {
  const current = db.prepare("SELECT * FROM praise_types WHERE id = ?").get(id);
  if (!current) throw notFound("Type not found.");
  const name = has(patch, "name") ? validateTypeName(patch.name) : current.name;
  assertUniqueTypeName(db, name, id);
  const archived = has(patch, "archived") ? (patch.archived ? 1 : 0) : current.archived;
  return mapPraiseType(db.prepare("UPDATE praise_types SET name = ?, archived = ? WHERE id = ? RETURNING *").get(name, archived, id));
};

/** Removes an unused type; a type with entries is archived so old entries keep their label. */
export const deleteOrArchivePraiseType = (db, id) => {
  if (!db.prepare("SELECT id FROM praise_types WHERE id = ?").get(id)) throw notFound("Type not found.");
  const used = db.prepare("SELECT COUNT(*) AS n FROM praise_entries WHERE type_id = ?").get(id).n;
  if (used > 0) {
    db.prepare("UPDATE praise_types SET archived = 1 WHERE id = ?").run(id);
    return "archived";
  }
  db.prepare("DELETE FROM praise_types WHERE id = ?").run(id);
  return "deleted";
};

// ── Entries ───────────────────────────────────────────────────────────────────

const normalizeLink = (value) => {
  const link = String(value ?? "").trim();
  if (!link) return "";
  if (link.length > LINK_MAX) throw badRequest(`Link must be ${LINK_MAX} characters or fewer.`);
  if (/^[A-Z][A-Z0-9_]*-\d+$/i.test(link)) return link.toUpperCase();
  let url;
  try { url = new URL(link); } catch { throw badRequest("Link must be a web address (https://…) or a Jira issue key such as ABC-123."); }
  if (!["https:", "http:"].includes(url.protocol)) throw badRequest("Link must start with https:// or http://.");
  return link;
};

const optionalId = (value, label) => {
  if (value === null || value === undefined || value === "") return null;
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw badRequest(`Choose a valid ${label}.`);
  return id;
};

export const validatePraiseInput = (input = {}, { partial = false } = {}) => {
  if (!input || typeof input !== "object") throw badRequest("Details are required.");
  const out = {};
  if (!partial || has(input, "receivedDate")) {
    if (!isIsoDate(input.receivedDate)) throw badRequest("Date received is required (YYYY-MM-DD).");
    out.receivedDate = input.receivedDate;
  }
  if (!partial || has(input, "typeId")) {
    const typeId = optionalId(input.typeId, "type");
    if (!typeId) throw badRequest("Choose a type.");
    out.typeId = typeId;
  }
  if (!partial || has(input, "fromName")) {
    const fromName = String(input.fromName ?? "").trim();
    if (fromName.length > FROM_MAX) throw badRequest(`From must be ${FROM_MAX} characters or fewer.`);
    out.fromName = fromName;
  }
  if (!partial || has(input, "text")) {
    const text = String(input.text ?? "").trim();
    if (!text) throw badRequest("Add what was said, or a short summary.");
    if (text.length > TEXT_MAX) throw badRequest(`What was said must be ${TEXT_MAX} characters or fewer.`);
    out.text = text;
  }
  if (!partial || has(input, "link")) out.link = normalizeLink(input.link);
  if (!partial || has(input, "goalId")) out.goalId = optionalId(input.goalId, "goal");
  return out;
};

const assertRefs = (db, { typeId, goalId }) => {
  if (typeId && !db.prepare("SELECT id FROM praise_types WHERE id = ?").get(typeId)) throw badRequest("That type no longer exists. Refresh and try again.");
  if (goalId && !db.prepare("SELECT id FROM personal_goals WHERE id = ?").get(goalId)) throw badRequest("That goal no longer exists. Refresh and try again.");
};

const ENTRY_SELECT = `SELECT e.*, t.name AS type_name, g.title AS goal_title
  FROM praise_entries e
  JOIN praise_types t ON t.id = e.type_id
  LEFT JOIN personal_goals g ON g.id = e.goal_id`;

export const mapPraise = (row) => ({
  id: row.id,
  receivedDate: row.received_date,
  typeId: row.type_id,
  typeName: row.type_name || "",
  fromName: row.from_name || "",
  text: row.text,
  link: row.link || "",
  goalId: row.goal_id ?? null,
  goalTitle: row.goal_title || "",
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export const listPraise = (db, { from = "", to = "", typeId = null, goalId = null } = {}) => {
  const where = [];
  const params = [];
  if (from) { where.push("e.received_date >= ?"); params.push(from); }
  if (to) { where.push("e.received_date <= ?"); params.push(to); }
  if (typeId) { where.push("e.type_id = ?"); params.push(typeId); }
  if (goalId) { where.push("e.goal_id = ?"); params.push(goalId); }
  return db.prepare(`${ENTRY_SELECT} ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
    ORDER BY e.received_date DESC, e.id DESC`).all(...params).map(mapPraise);
};

const getPraise = (db, id) => {
  const row = db.prepare(`${ENTRY_SELECT} WHERE e.id = ?`).get(id);
  if (!row) throw notFound("Entry not found.");
  return mapPraise(row);
};

export const createPraise = (db, input) => {
  const value = validatePraiseInput(input);
  assertRefs(db, value);
  const row = db.prepare(`INSERT INTO praise_entries (received_date, type_id, from_name, text, link, goal_id)
    VALUES (@receivedDate, @typeId, @fromName, @text, @link, @goalId) RETURNING id`).get(value);
  return getPraise(db, row.id);
};

export const updatePraise = (db, id, patch) => {
  const current = getPraise(db, id);
  const change = validatePraiseInput(patch, { partial: true });
  assertRefs(db, change);
  const merged = { ...current, ...change };
  db.prepare(`UPDATE praise_entries SET received_date = @receivedDate, type_id = @typeId, from_name = @fromName,
    text = @text, link = @link, goal_id = @goalId, updated_at = CURRENT_TIMESTAMP WHERE id = @id`).run({
    id,
    receivedDate: merged.receivedDate,
    typeId: merged.typeId,
    fromName: merged.fromName,
    text: merged.text,
    link: merged.link,
    goalId: merged.goalId,
  });
  return getPraise(db, id);
};

export const deletePraise = (db, id) => {
  getPraise(db, id);
  db.prepare("DELETE FROM praise_entries WHERE id = ?").run(id);
};

export { formatPraiseText, PRAISE_REPORT_LIMIT } from "../../shared/praiseText.mjs";
