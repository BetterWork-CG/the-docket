import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getRequestOperationContext } from "../lib/jiraRouteContext.mjs";
import { createLogger, errorMessage } from "../lib/logger.mjs";
import { adfToPlainText } from "../lib/jiraCommentText.mjs";
import { createEntry, isIsoDate, listCategories, localToday } from "../lib/personalTracker.mjs";
import { createPraise, listPraiseTypes } from "../lib/personalPraise.mjs";
import { formatProfileForReport, getProfile, listGoals } from "../lib/personalGoals.mjs";
import { normalizeIssueKey, queueUpdate } from "../lib/taskUpdates.mjs";
import { buildWeekMarkdownFor, collectActivityForRange } from "../lib/weekReview.mjs";
import { listEvents } from "../lib/personalCalendar.mjs";
import { addDays, validateRange, weekRange } from "../lib/workActivity.mjs";
import {
  createMcpKey,
  getMcpStatus,
  listMcpActivity,
  logMcpActivity,
  MCP_KEY_HEADER,
  revokeMcpKey,
  verifyMcpKey,
} from "../lib/mcpAccess.mjs";

// The Docket MCP server (mcp/docket-mcp.mjs) talks to these /api/mcp/* endpoints.
// Every call needs the access key from Settings > Connect an AI tool, and browser
// requests (anything sending an Origin header) are refused.
//
// Rule: an AI tool can never post to Jira from here. queue_task_update only adds a
// draft for review; the user edits and posts it from the issue's row on Task Management.

const log = createLogger("mcp");
const MCP_SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../mcp/docket-mcp.mjs");
const TODO_MAX = 15;
const TODO_TEXT_MAX = 500;
const UPDATE_TEXT_MAX = 8000;
const DESCRIPTION_MAX = 4000;
const COMMENT_MAX = 1500;
const QUEUED_MESSAGE = "Queued in The Docket for review. Nothing was posted to Jira. "
  + "Ask the person to open the issue's row in the Task Management results table to edit and post it.";

const fail = (status, message) => Object.assign(new Error(message), { status });
const badRequest = (message) => fail(400, message);
const clip = (text, max) => {
  const value = String(text || "").trim();
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
};
const sameName = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();

const issueUrl = (operation, key) => {
  const base = String(operation.getCredentials?.()?.baseUrl || "").replace(/\/+$/, "");
  return base ? `${base}/browse/${encodeURIComponent(key)}` : "";
};

const jiraError = (result, what) => {
  if (result?.status === 404) return fail(404, `${what} was not found on this Jira site.`);
  if (result?.status === 401 || result?.status === 403) return fail(502, "Jira refused the request. Check the Jira token in The Docket's Settings.");
  return fail(502, `Could not read ${what} from Jira (${result?.status || "no response"}).`);
};

export const registerMcpRoutes = (app, context) => {
  const { withSiteOperation = (handler) => handler, getPersonalDb, apiPort } = context;

  // tool: name in the activity log; site: needs the active Jira site; fn returns { result, detail }.
  const mcp = (tool, { site = false } = {}, fn) => {
    const run = async (req, res) => {
      const personal = getPersonalDb();
      try {
        const operation = site ? getRequestOperationContext(req, context) : null;
        if (site && !operation.ensureEnvOrRespond(res)) {
          logMcpActivity(personal, { tool, detail: "Jira is not set up", ok: false });
          return undefined;
        }
        const { result, detail = "" } = await fn(req, { personal, operation });
        logMcpActivity(personal, { tool, detail });
        return res.json(result);
      } catch (error) {
        logMcpActivity(personal, { tool, detail: errorMessage(error), ok: false });
        if (error?.status) return res.status(error.status).json({ error: error.message });
        log.warn(`${tool} failed`, errorMessage(error));
        return res.status(500).json({ error: `${tool} failed. ${errorMessage(error)}` });
      }
    };
    const scoped = site ? withSiteOperation(run) : run;
    return (req, res) => {
      if (req.headers?.origin !== undefined) return res.status(403).json({ error: "The MCP endpoints are not available to web pages." });
      if (!verifyMcpKey(getPersonalDb(), req.headers?.[MCP_KEY_HEADER])) {
        return res.status(401).json({ error: "The Docket did not accept this key. Turn on Connect an AI tool in The Docket's Settings and copy the new key." });
      }
      return scoped(req, res);
    };
  };

  // ── Settings > Connect an AI tool (used by the app itself, no key) ──────────
  app.get("/api/tracker/mcp", (_req, res) => {
    const db = getPersonalDb();
    res.json({
      ...getMcpStatus(db),
      activity: listMcpActivity(db, { limit: 20 }),
      serverPath: MCP_SCRIPT,
      serverPathExists: existsSync(MCP_SCRIPT),
      apiUrl: `http://127.0.0.1:${apiPort || 8787}`,
    });
  });

  app.post("/api/tracker/mcp/key", (_req, res) => {
    res.status(201).json(createMcpKey(getPersonalDb()));
  });

  app.delete("/api/tracker/mcp/key", (_req, res) => {
    res.json(revokeMcpKey(getPersonalDb()));
  });

  // ── Endpoints for the MCP server (key required) ─────────────────────────────
  app.get("/api/mcp/ping", mcp("ping", {}, () => ({ result: { ok: true, today: localToday() } })));

  app.get("/api/mcp/my-work", mcp("get_my_work", { site: true }, async (req, { operation }) => {
    const limit = Math.min(Math.max(Number(req.query?.limit) || 25, 1), 50);
    const result = await operation.runJiraSearchRequest({
      jql: "assignee = currentUser() AND statusCategory != Done ORDER BY duedate ASC, priority DESC",
      maxResults: limit,
      fields: ["summary", "status", "priority", "duedate", "issuetype", "updated"],
    });
    if (!result?.ok) throw jiraError(result, "Your open work");
    const today = localToday();
    const items = (result.data?.issues || []).map((issue) => {
      const fields = issue.fields || {};
      const dueDate = String(fields.duedate || "");
      return {
        key: issue.key,
        summary: String(fields.summary || ""),
        status: String(fields.status?.name || ""),
        priority: String(fields.priority?.name || ""),
        type: String(fields.issuetype?.name || ""),
        dueDate,
        pastDue: Boolean(dueDate && dueDate < today),
        url: issueUrl(operation, issue.key),
      };
    });
    return { result: { today, items }, detail: `${items.length} open issue${items.length === 1 ? "" : "s"}` };
  }));

  app.get("/api/mcp/issue/:key", mcp("get_issue", { site: true }, async (req, { operation }) => {
    const key = normalizeIssueKey(req.params.key);
    const encoded = encodeURIComponent(key);
    const issue = await operation.jiraRequest({
      pathWithQuery: `/rest/api/3/issue/${encoded}?fields=summary,status,priority,duedate,issuetype,assignee,parent,description`,
    });
    if (!issue?.ok) throw jiraError(issue, key);
    const comments = await operation.jiraRequest({ pathWithQuery: `/rest/api/3/issue/${encoded}/comment?orderBy=-created&maxResults=5` });
    const fields = issue.data?.fields || {};
    return {
      result: {
        key,
        summary: String(fields.summary || ""),
        status: String(fields.status?.name || ""),
        priority: String(fields.priority?.name || ""),
        type: String(fields.issuetype?.name || ""),
        assignee: String(fields.assignee?.displayName || ""),
        dueDate: String(fields.duedate || ""),
        parent: fields.parent ? { key: fields.parent.key, summary: String(fields.parent.fields?.summary || "") } : null,
        description: clip(adfToPlainText(fields.description), DESCRIPTION_MAX),
        recentComments: (comments?.ok ? comments.data?.comments || [] : []).map((comment) => ({
          author: String(comment.author?.displayName || ""),
          created: String(comment.created || "").slice(0, 10),
          text: clip(adfToPlainText(comment.body), COMMENT_MAX),
        })),
        url: issueUrl(operation, key),
      },
      detail: key,
    };
  }));

  app.post("/api/mcp/updates", mcp("queue_task_update", { site: true }, async (req, { operation }) => {
    const key = normalizeIssueKey(req.body?.issueKey);
    const text = String(req.body?.text || "").trim();
    if (!text) throw badRequest("The update text is empty.");
    if (text.length > UPDATE_TEXT_MAX) throw badRequest(`Keep the update to ${UPDATE_TEXT_MAX} characters or fewer.`);
    const issue = await operation.jiraRequest({ pathWithQuery: `/rest/api/3/issue/${encodeURIComponent(key)}?fields=summary` });
    if (!issue?.ok) throw jiraError(issue, key);
    const queued = queueUpdate(operation.getDb(), {
      issueKey: key,
      draftText: text,
      source: "mcp",
      sourceLabel: String(req.body?.sourceLabel || "AI tool"),
    });
    return {
      result: { id: queued.id, issueKey: key, issueSummary: String(issue.data?.fields?.summary || ""), status: queued.status, message: QUEUED_MESSAGE },
      detail: `${key} queued for review`,
    };
  }));

  app.get("/api/mcp/week", mcp("get_week_activity", { site: true }, async (req, { personal, operation }) => {
    const range = weekRange(isIsoDate(req.query?.start) ? req.query.start : localToday());
    const activity = await collectActivityForRange(operation, range);
    return {
      result: { ...range, markdown: buildWeekMarkdownFor(personal, range, activity), notices: activity.notices || [] },
      detail: `week of ${range.from}`,
    };
  }));

  app.post("/api/mcp/todos", mcp("add_todo", {}, (req, { personal }) => {
    const text = String(req.body?.text || "").trim();
    if (!text) throw badRequest("The to-do text is empty.");
    if (text.length > TODO_TEXT_MAX) throw badRequest(`Keep the to-do to ${TODO_TEXT_MAX} characters or fewer.`);
    const dueDate = String(req.body?.dueDate || "");
    if (dueDate && !isIsoDate(dueDate)) throw badRequest("dueDate must be YYYY-MM-DD.");
    const priority = Math.min(5, Math.max(1, Math.round(Number(req.body?.priority ?? 3)) || 3));
    if (personal.prepare("SELECT COUNT(*) AS n FROM todos WHERE done = 0").get().n >= TODO_MAX) {
      throw badRequest(`The to-do list already has ${TODO_MAX} open items. Finish or remove one first.`);
    }
    const row = personal.prepare(`INSERT INTO todos (text, priority, due_date, done, created_at, completed_at, client_id, show_on_task_management)
      VALUES (?, ?, ?, 0, CURRENT_TIMESTAMP, '', NULL, 1) RETURNING id`).get(text, priority, dueDate);
    return { result: { id: row.id, text, priority, dueDate }, detail: clip(text, 80) };
  }));

  app.post("/api/mcp/tracker-entries", mcp("log_tracker_entry", {}, (req, { personal }) => {
    const categories = listCategories(personal);
    const name = String(req.body?.category || "").trim();
    const category = categories.find((item) => sameName(item.name, name));
    if (!category) {
      throw badRequest(`No My Tracker category is called "${name}". Categories: ${categories.map((item) => item.name).join(", ") || "none yet"}.`);
    }
    const entry = createEntry(personal, {
      categoryId: category.id,
      entryDate: req.body?.date || localToday(),
      amount: req.body?.amount,
      note: req.body?.note,
    });
    return { result: { ...entry, category: category.name, unit: category.unit }, detail: `${entry.amount} ${category.unit} ${category.name} on ${entry.entryDate}` };
  }));

  app.post("/api/mcp/praise", mcp("log_praise", {}, (req, { personal }) => {
    const types = listPraiseTypes(personal);
    const typeName = String(req.body?.type || "Other").trim();
    const type = types.find((item) => sameName(item.name, typeName));
    if (!type) throw badRequest(`No praise type is called "${typeName}". Types: ${types.map((item) => item.name).join(", ")}.`);
    let goalId = null;
    if (req.body?.goal) {
      const goal = listGoals(personal).find((item) => sameName(item.title, req.body.goal));
      if (!goal) throw badRequest(`No goal is called "${req.body.goal}". Use get_my_goals for the exact titles.`);
      goalId = goal.id;
    }
    const saved = createPraise(personal, {
      receivedDate: req.body?.receivedDate,
      typeId: type.id,
      fromName: req.body?.from,
      text: req.body?.text,
      link: req.body?.link,
      goalId,
    });
    return { result: saved, detail: `${type.name} received ${saved.receivedDate}` };
  }));

  app.get("/api/mcp/meetings", mcp("get_my_meetings", {}, (req, { personal }) => {
    const from = isIsoDate(req.query?.from) ? req.query.from : localToday();
    const to = isIsoDate(req.query?.to) ? req.query.to : addDays(from, 6);
    validateRange({ from, to });
    const items = listEvents(personal, { from, to }).map(({ id, loggedEntryId, ...event }) => event);
    return { result: { from, to, items }, detail: `${items.length} meeting${items.length === 1 ? "" : "s"} ${from} to ${to}` };
  }));

  app.get("/api/mcp/goals", mcp("get_my_goals", {}, (_req, { personal }) => {
    const goals = listGoals(personal);
    return {
      result: {
        aboutMe: formatProfileForReport(getProfile(personal)),
        goals: goals.map((goal) => ({ title: goal.title, criteria: goal.criteria, periodStart: goal.periodStart, periodEnd: goal.periodEnd })),
        trackerCategories: listCategories(personal).map((item) => ({ name: item.name, unit: item.unit })),
        praiseTypes: listPraiseTypes(personal).map((item) => item.name),
      },
      detail: `${goals.length} goal${goals.length === 1 ? "" : "s"}`,
    };
  }));
};
