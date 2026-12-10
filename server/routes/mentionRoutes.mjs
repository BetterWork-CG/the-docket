import { getRequestOperationContext } from "../lib/jiraRouteContext.mjs";
import { collectMentions, normalizeMentionLookbackDays } from "../lib/jiraMentions.mjs";
import { createLogger, errorMessage } from "../lib/logger.mjs";
// @-mention call-out: recent Jira comments/descriptions tagging the current user, plus local "seen" marks.

const log = createLogger("mentions");
const MAX_SEEN_IDS = 500;
const SEEN_RETENTION_DAYS = 180;

const cleanIds = (value) =>
  [...new Set((Array.isArray(value) ? value : []).map((id) => String(id || "").trim()).filter(Boolean))]
    .filter((id) => id.length <= 200)
    .slice(0, MAX_SEEN_IDS);

export const registerMentionRoutes = (app, context) => {
  const { withSiteOperation = (handler) => handler } = context;

  app.get("/api/jira/mentions", withSiteOperation(async (req, res) => {
    const { jiraRequest, runJiraSearchRequest, ensureEnvOrRespond, getDb, resolveCurrentJiraUser } =
      getRequestOperationContext(req, context);
    if (!ensureEnvOrRespond(res)) return;

    try {
      const me = await resolveCurrentJiraUser();
      if (!me?.accountId) {
        return res.status(502).json({ error: "Could not identify your Jira account." });
      }
      const result = await collectMentions({
        accountId: me.accountId,
        days: normalizeMentionLookbackDays(req.query?.days),
        runJiraSearchRequest: (jql, paging) => runJiraSearchRequest({ jql, ...paging }),
        jiraRequest,
      });
      const db = getDb();
      const seenRows = result.items.length
        ? db.prepare(`SELECT mention_id FROM mention_seen WHERE mention_id IN (${result.items.map(() => "?").join(",")})`)
          .all(...result.items.map((item) => item.id))
        : [];
      const seen = new Set(seenRows.map((row) => row.mention_id));
      return res.json({
        ...result,
        currentUserDisplayName: String(me.displayName || "").trim(),
        refreshedAt: new Date().toISOString(),
        items: result.items.map((item) => ({ ...item, seen: seen.has(item.id) })),
      });
    } catch (error) {
      log.warn("Mention lookup failed", { error: errorMessage(error) });
      return res.status(500).json({ error: "Failed to load mentions", message: errorMessage(error) });
    }
  }));

  app.post("/api/jira/mentions/seen", withSiteOperation((req, res) => {
    const { getDb } = getRequestOperationContext(req, context);
    const ids = cleanIds(req.body?.ids);
    if (!ids.length) return res.status(400).json({ error: "No mention ids given" });
    const seen = req.body?.seen !== false;
    const db = getDb();
    const markSeen = db.prepare("INSERT OR REPLACE INTO mention_seen (mention_id, seen_at) VALUES (?, CURRENT_TIMESTAMP)");
    const markUnseen = db.prepare("DELETE FROM mention_seen WHERE mention_id = ?");
    db.transaction(() => {
      for (const id of ids) (seen ? markSeen : markUnseen).run(id);
      db.prepare(`DELETE FROM mention_seen WHERE seen_at < datetime('now', '-${SEEN_RETENTION_DAYS} days')`).run();
    })();
    return res.json({ ok: true, ids, seen });
  }));
};
