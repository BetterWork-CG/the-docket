import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

// Access key and activity log for The Docket MCP server (mcp/docket-mcp.mjs).
// The key is shown once when it is created. Only its SHA-256 hash is stored, in the
// personal database. Turning the connection off deletes the hash, so every AI tool
// that holds the old key stops working at once.

export const MCP_KEY_HEADER = "x-docket-mcp-key";
const HASH_KEY = "mcp_key_hash";
const CREATED_KEY = "mcp_key_created";
const KEY_PREFIX = "dkt_";
const ACTIVITY_KEEP = 200;
const DETAIL_MAX = 200;

const hash = (value) => createHash("sha256").update(String(value), "utf8").digest();

const readMeta = (db, key) => db.prepare("SELECT value FROM tracker_meta WHERE key = ?").get(key)?.value ?? null;

export const getMcpStatus = (db) => {
  const created = readMeta(db, CREATED_KEY);
  return { enabled: Boolean(readMeta(db, HASH_KEY)), keyCreatedAt: created || null };
};

export const createMcpKey = (db, { now = new Date() } = {}) => {
  const key = `${KEY_PREFIX}${randomBytes(32).toString("base64url")}`;
  const upsert = db.prepare(`INSERT INTO tracker_meta (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value`);
  db.transaction(() => {
    upsert.run(HASH_KEY, hash(key).toString("hex"));
    upsert.run(CREATED_KEY, now.toISOString());
  })();
  return { key, ...getMcpStatus(db) };
};

export const revokeMcpKey = (db) => {
  db.prepare("DELETE FROM tracker_meta WHERE key IN (?, ?)").run(HASH_KEY, CREATED_KEY);
  return getMcpStatus(db);
};

export const verifyMcpKey = (db, candidate) => {
  const stored = readMeta(db, HASH_KEY);
  if (!stored || typeof candidate !== "string" || !candidate.startsWith(KEY_PREFIX)) return false;
  const expected = Buffer.from(stored, "hex");
  const actual = hash(candidate);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
};

export const logMcpActivity = (db, { tool, detail = "", ok = true }) => {
  db.prepare("INSERT INTO mcp_activity (tool, detail, ok) VALUES (?, ?, ?)")
    .run(String(tool).slice(0, 60), String(detail || "").replace(/\s+/g, " ").trim().slice(0, DETAIL_MAX), ok ? 1 : 0);
  db.prepare("DELETE FROM mcp_activity WHERE id <= (SELECT MAX(id) FROM mcp_activity) - ?").run(ACTIVITY_KEEP);
};

export const listMcpActivity = (db, { limit = 20 } = {}) => db
  .prepare("SELECT id, at, tool, detail, ok FROM mcp_activity ORDER BY id DESC LIMIT ?")
  .all(Math.min(Math.max(Number(limit) || 20, 1), ACTIVITY_KEEP))
  .map((row) => ({ id: row.id, at: row.at, tool: row.tool, detail: row.detail, ok: row.ok === 1 }));
