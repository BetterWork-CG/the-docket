// Jira task updates waiting for review. Nothing here posts to Jira: posting happens only
// from the review list, after the user clicks Post (G's rule: always review before posting).

const ISSUE_KEY = /^[A-Z][A-Z0-9_]*-\d+$/;
const DRAFT_MAX = 8000;
const RAW_MAX = 20000;
const LABEL_MAX = 80;
export const UPDATE_SOURCES = new Set(["paste", "mcp"]);

const badRequest = (message) => Object.assign(new Error(message), { status: 400 });
const notFound = (message) => Object.assign(new Error(message), { status: 404 });

export const normalizeIssueKey = (value) => {
  const key = String(value || "").trim().toUpperCase();
  if (!ISSUE_KEY.test(key)) throw badRequest("Enter a Jira issue key such as ABC-123.");
  return key;
};

// Best-effort scrub of obvious secrets before pasted text is stored or sent to the AI provider.
const SECRET_PATTERNS = [
  [/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{12,}/gi, "$1 [redacted]"],
  [/\b((?:api[_-]?key|token|secret|password|passwd|pwd|client[_-]?secret|access[_-]?key)\s*[:=]\s*)("[^"]*"|'[^']*'|\S+)/gi, "$1[redacted]"],
  [/\bgh[pousr]_[A-Za-z0-9]{20,}\b/g, "[redacted]"],
  [/\bglpat-[A-Za-z0-9_-]{20,}\b/g, "[redacted]"],
  [/\bAKIA[0-9A-Z]{16}\b/g, "[redacted]"],
  [/\bdapi[0-9a-f]{32}\b/gi, "[redacted]"],
  [/\bxox[abpr]-[A-Za-z0-9-]{10,}\b/g, "[redacted]"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, "[redacted private key]"],
];

export const redactSecrets = (text) => SECRET_PATTERNS.reduce((out, [pattern, replacement]) => out.replace(pattern, replacement), String(text || ""));

export const mapUpdate = (row) => ({
  id: row.id,
  issueKey: row.issue_key,
  source: row.source,
  sourceLabel: row.source_label || "",
  rawInput: row.raw_input || "",
  draftText: row.draft_text,
  status: row.status,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  postedAt: row.posted_at || "",
});

const getRow = (db, id) => db.prepare("SELECT * FROM task_update_drafts WHERE id = ?").get(id);

export const getUpdate = (db, id) => {
  const row = getRow(db, id);
  if (!row) throw notFound("Update not found.");
  return mapUpdate(row);
};

const cleanDraft = (value) => {
  const text = String(value ?? "").trim();
  if (!text) throw badRequest("The update is empty.");
  if (text.length > DRAFT_MAX) throw badRequest(`The update must be ${DRAFT_MAX} characters or fewer.`);
  return text;
};

export const queueUpdate = (db, { issueKey, draftText, source = "paste", sourceLabel = "", rawInput = "" } = {}) => {
  const key = normalizeIssueKey(issueKey);
  if (!UPDATE_SOURCES.has(source)) throw badRequest("Unknown update source.");
  const row = db.prepare(`INSERT INTO task_update_drafts (issue_key, source, source_label, raw_input, draft_text)
    VALUES (?, ?, ?, ?, ?) RETURNING *`).get(
    key,
    source,
    String(sourceLabel || "").trim().slice(0, LABEL_MAX),
    redactSecrets(String(rawInput || "")).slice(0, RAW_MAX),
    redactSecrets(cleanDraft(draftText)),
  );
  return mapUpdate(row);
};

export const listUpdates = (db, { status = "pending", limit = 50 } = {}) => {
  const rows = status === "all"
    ? db.prepare("SELECT * FROM task_update_drafts ORDER BY id DESC LIMIT ?").all(limit)
    : db.prepare("SELECT * FROM task_update_drafts WHERE status = ? ORDER BY id DESC LIMIT ?").all(status, limit);
  return rows.map(mapUpdate);
};

export const editUpdate = (db, id, { draftText } = {}) => {
  const current = getUpdate(db, id);
  if (current.status !== "pending") throw badRequest("Only updates waiting for review can be edited.");
  db.prepare("UPDATE task_update_drafts SET draft_text = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(cleanDraft(draftText), id);
  return getUpdate(db, id);
};

export const dismissUpdate = (db, id) => {
  const current = getUpdate(db, id);
  if (current.status !== "pending") throw badRequest("This update is no longer waiting for review.");
  db.prepare("UPDATE task_update_drafts SET status = 'dismissed', updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(id);
  return getUpdate(db, id);
};

/** Marks an update posted; the caller posts to Jira first and only calls this on success. */
export const markPosted = (db, id, { draftText } = {}) => {
  db.prepare(`UPDATE task_update_drafts SET status = 'posted', draft_text = ?, posted_at = CURRENT_TIMESTAMP,
    updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'pending'`).run(cleanDraft(draftText), id);
  return getUpdate(db, id);
};

export const countPending = (db) => db.prepare("SELECT COUNT(*) AS n FROM task_update_drafts WHERE status = 'pending'").get().n;
