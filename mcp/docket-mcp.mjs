#!/usr/bin/env node
// The Docket MCP server.
//
// Lets an AI tool (Claude Desktop or Claude Code, VS Code Copilot, Cursor, ...) read your
// open Jira work and goals from The Docket and add things to it: task updates (queued for
// your review), to-dos, My Tracker entries and praise.
//
// It never posts to Jira. queue_task_update only adds a draft for review (on the issue's results-table row) in
// Task Management, where you edit it and click Post yourself.
//
// Needs The Docket running on this computer, and the access key from
// Settings > Connect an AI tool:
//   DOCKET_MCP_KEY  the key (required)
//   DOCKET_API_URL  The Docket's local API (default http://127.0.0.1:8787)

import { pathToFileURL } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

export const DEFAULT_API_URL = "http://127.0.0.1:8787";
const KEY_HEADER = "X-Docket-Mcp-Key";
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISSUE_KEY = /^[A-Za-z][A-Za-z0-9_]*-\d+$/;

export class DocketApiError extends Error {}

export const createDocketClient = ({ apiUrl = DEFAULT_API_URL, key, fetchImpl = globalThis.fetch } = {}) => {
  const base = String(apiUrl || DEFAULT_API_URL).replace(/\/+$/, "");
  const { hostname } = new URL(base);
  if (!["127.0.0.1", "localhost"].includes(hostname)) throw new DocketApiError("DOCKET_API_URL must point at this computer (127.0.0.1 or localhost).");

  const call = async (path, { method = "GET", body, site = false } = {}) => {
    if (!key) throw new DocketApiError("DOCKET_MCP_KEY is not set. Copy the key from The Docket: Settings > Connect an AI tool.");
    const headers = { Accept: "application/json", [KEY_HEADER]: key };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (site) {
      // Site-scoped calls carry the active Jira site, the same way the app does.
      const health = await request("/api/health", { Accept: "application/json" });
      const context = health?.siteContext || {};
      headers["X-Docket-Site"] = context.instanceId || "legacy";
      headers["X-Docket-Generation"] = String(context.generation || "");
    }
    return request(path, headers, method, body);
  };

  const request = async (path, headers, method = "GET", body) => {
    let response;
    try {
      response = await fetchImpl(`${base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    } catch {
      throw new DocketApiError(`Could not reach The Docket at ${base}. Is The Docket open?`);
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new DocketApiError(data?.error || `The Docket returned ${response.status}.`);
    return data;
  };

  return { call };
};

const asText = (value) => ({ content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }] });

const run = (fn) => async (args) => {
  try {
    return asText(await fn(args || {}));
  } catch (error) {
    return { isError: true, content: [{ type: "text", text: error instanceof DocketApiError ? error.message : `The Docket tool failed: ${error?.message || error}` }] };
  }
};

export const createDocketMcpServer = (client, { version = "1.0.0" } = {}) => {
  const server = new McpServer(
    { name: "the-docket", version },
    {
      instructions: [
        "The Docket is the person's local Jira task manager and review-evidence tracker.",
        "Use get_my_work and get_issue to see their open Jira work before writing an update.",
        "queue_task_update never posts to Jira: it queues a draft that the person reviews and posts from The Docket.",
        "Write task updates in plain language: what changed, why it matters, what is next, and any blocker. Do not include secrets, tokens or internal hostnames.",
        "Only log praise or tracker hours the person gave you or asked you to log; never invent them.",
      ].join(" "),
    },
  );

  server.registerTool("get_my_work", {
    title: "My open Jira work",
    description: "List the open Jira issues assigned to the person on the active Jira site, soonest due first, with status, priority, due date and whether each is past due.",
    inputSchema: { limit: z.number().int().min(1).max(50).optional().describe("How many issues to return (default 25).") },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, run(({ limit }) => client.call(`/api/mcp/my-work${limit ? `?limit=${limit}` : ""}`, { site: true })));

  server.registerTool("get_issue", {
    title: "Read a Jira issue",
    description: "Read one Jira issue: summary, status, priority, due date, parent, description and its five latest comments.",
    inputSchema: { issueKey: z.string().regex(ISSUE_KEY).describe("Jira issue key, for example ABC-123.") },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, run(({ issueKey }) => client.call(`/api/mcp/issue/${encodeURIComponent(issueKey.toUpperCase())}`, { site: true })));

  server.registerTool("queue_task_update", {
    title: "Queue a Jira task update for review",
    description: "Queue a task update (a Jira comment) for the person to review in The Docket. It is NOT posted to Jira: the person edits it and clicks Post on the issue's row in the Task Management results table. Use it after coding or a chat to summarize what changed on an issue.",
    inputSchema: {
      issueKey: z.string().regex(ISSUE_KEY).describe("Jira issue key, for example ABC-123."),
      text: z.string().min(1).max(8000).describe("The update, in plain language: what changed, why it matters, what is next, blockers."),
      sourceLabel: z.string().max(80).optional().describe("Where the update came from, for example 'Claude Code in my-repo'."),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, run(({ issueKey, text, sourceLabel }) => client.call("/api/mcp/updates", { method: "POST", site: true, body: { issueKey: issueKey.toUpperCase(), text, sourceLabel } })));

  server.registerTool("add_todo", {
    title: "Add a to-do",
    description: "Add an item to the person's to-do list in The Docket (shown on My Tracker and Task Management).",
    inputSchema: {
      text: z.string().min(1).max(500),
      dueDate: z.string().regex(ISO_DATE).optional().describe("YYYY-MM-DD"),
      priority: z.number().int().min(1).max(5).optional().describe("1 (highest) to 5 (lowest); default 3."),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, run((args) => client.call("/api/mcp/todos", { method: "POST", body: args })));

  server.registerTool("log_tracker_entry", {
    title: "Log time in My Tracker",
    description: "Log an amount (for example training hours) against one of the person's My Tracker categories. get_my_goals lists the category names.",
    inputSchema: {
      category: z.string().min(1).describe("Category name, for example Training."),
      amount: z.number().positive(),
      date: z.string().regex(ISO_DATE).optional().describe("YYYY-MM-DD; default today."),
      note: z.string().max(500).optional(),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, run((args) => client.call("/api/mcp/tracker-entries", { method: "POST", body: args })));

  server.registerTool("log_praise", {
    title: "Log praise or feedback",
    description: "Save praise, a thank-you, feedback or a recognition award the person received, for review evidence. The date received is required. get_my_goals lists the praise types and goal titles.",
    inputSchema: {
      receivedDate: z.string().regex(ISO_DATE).describe("Date it was received, YYYY-MM-DD."),
      text: z.string().min(1).max(4000).describe("What was said, or a short summary."),
      from: z.string().max(120).optional().describe("Who it came from."),
      type: z.string().optional().describe("Praise type name; default Other."),
      link: z.string().url().optional().describe("Link to the email, chat or award, if any."),
      goal: z.string().optional().describe("Exact title of the goal it supports, if any."),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, run((args) => client.call("/api/mcp/praise", { method: "POST", body: args })));

  server.registerTool("get_my_meetings", {
    title: "My meetings",
    description: "List meetings from the calendars the person imported into The Docket (an .ics export or link): title, time, length, organizer and location. Default: today and the next 6 days; at most 31 days.",
    inputSchema: {
      from: z.string().regex(ISO_DATE).optional().describe("First date, YYYY-MM-DD; default today."),
      to: z.string().regex(ISO_DATE).optional().describe("Last date, YYYY-MM-DD; default 6 days after from."),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, run(({ from, to }) => {
    const params = new URLSearchParams();
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    const query = params.toString();
    return client.call(`/api/mcp/meetings${query ? `?${query}` : ""}`);
  }));

  server.registerTool("get_my_goals", {
    title: "My goals and About me",
    description: "Read the person's goals with success criteria, their About me (role, level, focus), My Tracker category names and praise types.",
    inputSchema: {},
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, run(() => client.call("/api/mcp/goals")));

  server.registerTool("get_week_activity", {
    title: "Week in review",
    description: "Build the Week in review notes (Monday to Sunday) from Jira activity, finished to-dos, My Tracker, praise and end-of-day notes. Read only; nothing is saved.",
    inputSchema: { start: z.string().regex(ISO_DATE).optional().describe("Any date in the week, YYYY-MM-DD; default this week.") },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, run(({ start }) => client.call(`/api/mcp/week${start ? `?start=${start}` : ""}`, { site: true })));

  return server;
};

const main = async () => {
  const client = createDocketClient({ apiUrl: process.env.DOCKET_API_URL, key: process.env.DOCKET_MCP_KEY });
  const server = createDocketMcpServer(client);
  await server.connect(new StdioServerTransport());
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    // stdout is the MCP channel, so errors go to stderr.
    process.stderr.write(`The Docket MCP server failed to start: ${error?.message || error}\n`);
    process.exit(1);
  });
}
