import { getRequestOperationContext } from "../lib/jiraRouteContext.mjs";
import { createLogger, errorMessage } from "../lib/logger.mjs";
import { pushNoteCommentWithImages } from "../lib/jiraNoteComment.mjs";
import { buildTaskUpdateSystemPrompt } from "../lib/aiInstructions.mjs";
import { formatProfileForReport, getProfile } from "../lib/personalGoals.mjs";
import {
  dismissUpdate,
  editUpdate,
  getUpdate,
  listUpdates,
  markPosted,
  normalizeIssueKey,
  queueUpdate,
  redactSecrets,
} from "../lib/taskUpdates.mjs";

// "Updates to review": Jira task updates drafted from pasted text (or queued by an AI tool
// through The Docket MCP server). Posting to Jira only ever happens from POST .../post,
// which the UI calls when the user clicks Post.

const log = createLogger("task-updates");
const PASTE_MAX = 20000;
const STATUSES = new Set(["pending", "posted", "dismissed", "all"]);

const badRequest = (message) => Object.assign(new Error(message), { status: 400 });

const parseId = (value) => {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw badRequest("Invalid id.");
  return id;
};

export const registerTaskUpdateRoutes = (app, context) => {
  const { withSiteOperation = (handler) => handler, completeNarrative } = context;
  const posting = new Set();

  const handle = (label, handler) => withSiteOperation(async (req, res) => {
    try {
      const result = await handler(req, res, getRequestOperationContext(req, context));
      if (!res.headersSent) res.json(result);
    } catch (error) {
      if (error?.status) return res.status(error.status).json({ error: error.message });
      log.warn(`${label} failed`, errorMessage(error));
      return res.status(500).json({ error: `${label} failed. ${errorMessage(error)}` });
    }
  });

  app.get("/api/updates", handle("Loading updates", (req, _res, ctx) => {
    const status = STATUSES.has(req.query?.status) ? req.query.status : "pending";
    return { items: listUpdates(ctx.getDb(), { status }) };
  }));

  app.post("/api/updates/draft", handle("Drafting the update", async (req, res, ctx) => {
    if (!ctx.ensureEnvOrRespond(res)) return undefined;
    const issueKey = normalizeIssueKey(req.body?.issueKey);
    const pasted = redactSecrets(String(req.body?.pasted || "").trim());
    if (!pasted) throw badRequest("Paste your commits, PR or MR description, notes or an AI chat summary first.");
    if (pasted.length > PASTE_MAX) throw badRequest(`Paste ${PASTE_MAX} characters or fewer.`);
    const issue = await ctx.jiraRequest({ pathWithQuery: `/rest/api/3/issue/${encodeURIComponent(issueKey)}?fields=summary,status` });
    if (!issue?.ok) {
      throw Object.assign(new Error(issue?.status === 404 ? `${issueKey} was not found on this Jira site.` : `Could not read ${issueKey} from Jira.`), { status: issue?.status === 404 ? 404 : 502 });
    }
    const summary = String(issue.data?.fields?.summary || "").trim();
    const status = String(issue.data?.fields?.status?.name || "").trim();
    const profile = context.getPersonalDb ? formatProfileForReport(getProfile(context.getPersonalDb())) : "";
    const draft = await completeNarrative({
      systemPrompt: buildTaskUpdateSystemPrompt({ profile }),
      context: [`Issue: ${issueKey} ${summary}${status ? ` (status: ${status})` : ""}`, "", "What I pasted:", pasted].join("\n"),
      label: "task update",
      aiPath: req.body?.aiPath,
    });
    const text = String(draft || "").trim();
    if (!text) throw Object.assign(new Error("The AI provider returned an empty draft. Try again."), { status: 502 });
    res.status(201);
    return { ...queueUpdate(ctx.getDb(), { issueKey, draftText: text, source: "paste", rawInput: pasted }), issueSummary: summary };
  }));

  app.post("/api/updates", handle("Queueing the update", (req, res, ctx) => {
    const source = req.body?.source === "mcp" ? "mcp" : "paste";
    res.status(201);
    return queueUpdate(ctx.getDb(), {
      issueKey: req.body?.issueKey,
      draftText: req.body?.draftText,
      source,
      sourceLabel: req.body?.sourceLabel,
      rawInput: req.body?.rawInput,
    });
  }));

  app.put("/api/updates/:id", handle("Saving the update", (req, _res, ctx) =>
    editUpdate(ctx.getDb(), parseId(req.params.id), { draftText: req.body?.draftText })));

  app.post("/api/updates/:id/dismiss", handle("Dismissing the update", (req, _res, ctx) =>
    dismissUpdate(ctx.getDb(), parseId(req.params.id))));

  app.post("/api/updates/:id/post", handle("Posting to Jira", async (req, res, ctx) => {
    if (!ctx.ensureEnvOrRespond(res)) return undefined;
    const id = parseId(req.params.id);
    const db = ctx.getDb();
    const current = getUpdate(db, id);
    if (current.status !== "pending") throw badRequest(current.status === "posted" ? "This update was already posted." : "This update was dismissed.");
    const text = String(req.body?.draftText ?? current.draftText).trim();
    if (!text) throw badRequest("The update is empty.");
    if (posting.has(id)) throw Object.assign(new Error("This update is already being posted."), { status: 409 });
    posting.add(id);
    try {
      const result = await pushNoteCommentWithImages({
        issueKey: current.issueKey,
        noteText: text,
        imageBuffers: [],
        jiraRequest: ctx.jiraRequest,
        jiraMultipartRequest: ctx.jiraMultipartRequest,
        resolveAttachmentMediaId: ctx.resolveJiraAttachmentMediaId,
      });
      if (!result?.ok) {
        const data = result?.data || {};
        throw Object.assign(new Error(data.errorMessages?.join(" ") || data.message || `Jira refused the comment (${result?.status}).`), { status: 502 });
      }
      log.info(`task update ${id} posted to ${current.issueKey}`);
      return markPosted(db, id, { draftText: text });
    } finally {
      posting.delete(id);
    }
  }));
};
