import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import express from "express";
import Database from "better-sqlite3";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { initDatabase } from "../server/db/schema.mjs";
import { openTodoDatabase } from "../server/db/todoDatabase.mjs";
import { createGoal } from "../server/lib/personalGoals.mjs";
import { createMcpKey, getMcpStatus, listMcpActivity, revokeMcpKey, verifyMcpKey } from "../server/lib/mcpAccess.mjs";
import { listUpdates } from "../server/lib/taskUpdates.mjs";
import { registerMcpRoutes } from "../server/routes/mcpRoutes.mjs";
import { createDocketClient, createDocketMcpServer } from "../mcp/docket-mcp.mjs";

const withPersonal = async (run) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "docket-mcp-"));
  const db = openTodoDatabase(dir);
  try { return await run(db); } finally { db.close(); fs.rmSync(dir, { recursive: true, force: true }); }
};

test("the access key is shown once, stored only as a hash, and can be turned off", async () => {
  await withPersonal((db) => {
    assert.equal(getMcpStatus(db).enabled, false);
    assert.equal(verifyMcpKey(db, "dkt_anything"), false);
    const { key, enabled } = createMcpKey(db);
    assert.ok(enabled);
    assert.match(key, /^dkt_[A-Za-z0-9_-]{40,}$/);
    const stored = db.prepare("SELECT value FROM tracker_meta WHERE key = 'mcp_key_hash'").get().value;
    assert.notEqual(stored, key);
    assert.ok(verifyMcpKey(db, key));
    assert.equal(verifyMcpKey(db, `${key}x`), false);
    assert.equal(verifyMcpKey(db, undefined), false);
    const rotated = createMcpKey(db).key;
    assert.equal(verifyMcpKey(db, key), false, "rotating replaces the old key");
    assert.ok(verifyMcpKey(db, rotated));
    revokeMcpKey(db);
    assert.equal(verifyMcpKey(db, rotated), false);
  });
});

const withServer = async (run) => withPersonal(async (personal) => {
  const site = new Database(":memory:");
  initDatabase(site);
  const jiraCalls = [];
  const siteChecks = [];
  const app = express();
  app.use(express.json());
  registerMcpRoutes(app, {
    getPersonalDb: () => personal,
    getDb: () => site,
    apiPort: 8787,
    getCredentials: () => ({ baseUrl: "https://example.atlassian.net" }),
    ensureEnvOrRespond: () => true,
    withSiteOperation: (handler) => (req, res) => {
      siteChecks.push(req.headers["x-docket-site"]);
      if (!req.headers["x-docket-site"]) return res.status(409).json({ error: "site context required" });
      return handler(req, res);
    },
    resolveCurrentJiraUser: async () => ({ accountId: "me" }),
    runJiraSearchRequest: async ({ jql }) => {
      jiraCalls.push({ jql });
      return { ok: true, data: { issues: [
        { key: "ABC-1", fields: { summary: "Retry sync", status: { name: "In Progress" }, priority: { name: "High" }, duedate: "2000-01-01", issuetype: { name: "Task" } } },
      ] } };
    },
    jiraRequest: async (options) => {
      jiraCalls.push(options);
      if (options.method && options.method !== "GET") return assert.fail("The MCP endpoints must never write to Jira");
      if (options.pathWithQuery.includes("MISSING-1")) return { ok: false, status: 404, data: {} };
      if (options.pathWithQuery.includes("/comment")) {
        return { ok: true, data: { comments: [{ author: { displayName: "Sam" }, created: "2026-12-01T10:00:00.000+0000", body: "Looks good" }] } };
      }
      return { ok: true, data: { fields: { summary: "Retry sync", status: { name: "In Progress" }, description: "Fix retries" } } };
    },
  });
  const server = await new Promise((resolve) => { const listener = app.listen(0, "127.0.0.1", () => resolve(listener)); });
  const apiUrl = `http://127.0.0.1:${server.address().port}`;
  const { key } = createMcpKey(personal);
  const request = (url, { method = "GET", body, headers = {} } = {}) => fetch(`${apiUrl}${url}`, {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const withKey = (extra = {}) => ({ "X-Docket-Mcp-Key": key, "X-Docket-Site": "legacy", "X-Docket-Generation": "g1", ...extra });
  try {
    await run({ personal, site, request, withKey, key, apiUrl, jiraCalls, siteChecks });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    site.close();
  }
});

test("MCP endpoints need the key and refuse browser requests", async () => {
  await withServer(async ({ request, withKey, siteChecks }) => {
    assert.equal((await request("/api/mcp/goals")).status, 401);
    assert.equal((await request("/api/mcp/goals", { headers: { "X-Docket-Mcp-Key": "dkt_wrong" } })).status, 401);
    assert.equal((await request("/api/mcp/goals", { headers: withKey({ Origin: "http://localhost:5173" }) })).status, 403);
    assert.equal((await request("/api/mcp/my-work")).status, 401);
    assert.deepEqual(siteChecks, [], "unauthenticated calls never take a site lease");
    assert.equal((await request("/api/mcp/goals", { headers: withKey() })).status, 200);
  });
});

test("queue_task_update only queues a draft for review; nothing is posted to Jira", async () => {
  await withServer(async ({ site, request, withKey, jiraCalls, personal }) => {
    const res = await request("/api/mcp/updates", { method: "POST", headers: withKey(), body: { issueKey: "abc-1", text: "Merged the retry fix. token=abc123", sourceLabel: "Claude Code" } });
    assert.equal(res.status, 200);
    const queued = await res.json();
    assert.equal(queued.issueKey, "ABC-1");
    assert.equal(queued.status, "pending");
    assert.match(queued.message, /Nothing was posted to Jira/);
    const [draft] = listUpdates(site);
    assert.equal(draft.source, "mcp");
    assert.equal(draft.sourceLabel, "Claude Code");
    assert.match(draft.draftText, /token=\[redacted\]/);
    assert.ok(jiraCalls.every((call) => !call.method || call.method === "GET"));
    assert.equal((await request("/api/mcp/updates", { method: "POST", headers: withKey(), body: { issueKey: "MISSING-1", text: "x" } })).status, 404);
    assert.equal((await request("/api/mcp/updates", { method: "POST", headers: withKey(), body: { issueKey: "ABC-1", text: " " } })).status, 400);
    const activity = listMcpActivity(personal);
    assert.equal(activity[0].ok, false);
    assert.ok(activity.some((item) => item.tool === "queue_task_update" && item.ok && /ABC-1 queued/.test(item.detail)));
  });
});

test("reading work and issues returns plain fields and links", async () => {
  await withServer(async ({ request, withKey, jiraCalls }) => {
    const work = await (await request("/api/mcp/my-work?limit=5", { headers: withKey() })).json();
    assert.equal(work.items[0].key, "ABC-1");
    assert.equal(work.items[0].pastDue, true);
    assert.equal(work.items[0].url, "https://example.atlassian.net/browse/ABC-1");
    assert.match(jiraCalls[0].jql, /assignee = currentUser\(\)/);
    const issue = await (await request("/api/mcp/issue/abc-1", { headers: withKey() })).json();
    assert.equal(issue.summary, "Retry sync");
    assert.equal(issue.recentComments[0].author, "Sam");
    assert.equal(issue.recentComments[0].created, "2026-12-01");
  });
});

test("to-dos, tracker entries and praise are added to the personal database", async () => {
  await withServer(async ({ personal, request, withKey }) => {
    const todo = await request("/api/mcp/todos", { method: "POST", headers: withKey(), body: { text: "Write the runbook", dueDate: "2026-12-12", priority: 2 } });
    assert.equal(todo.status, 200);
    assert.equal(personal.prepare("SELECT text, priority, due_date FROM todos").get().text, "Write the runbook");
    assert.equal((await request("/api/mcp/todos", { method: "POST", headers: withKey(), body: { text: "x", dueDate: "12/12" } })).status, 400);

    const entry = await (await request("/api/mcp/tracker-entries", { method: "POST", headers: withKey(), body: { category: "training", amount: 1.5, date: "2026-12-09" } })).json();
    assert.equal(entry.category, "Training");
    assert.equal(entry.amount, 1.5);
    const unknown = await request("/api/mcp/tracker-entries", { method: "POST", headers: withKey(), body: { category: "Yoga", amount: 1 } });
    assert.equal(unknown.status, 400);
    assert.match((await unknown.json()).error, /Categories: Training, Time off/);

    createGoal(personal, { title: "Grow automation skills", criteria: "Ship two automations" });
    const praise = await (await request("/api/mcp/praise", { method: "POST", headers: withKey(), body: {
      receivedDate: "2026-12-08", text: "Thanks for the quick fix", from: "Pat", type: "praise email", goal: "grow automation skills",
    } })).json();
    assert.equal(praise.typeName || praise.type, "Praise email");
    assert.equal(praise.receivedDate, "2026-12-08");
    assert.equal((await request("/api/mcp/praise", { method: "POST", headers: withKey(), body: { text: "no date" } })).status, 400);
    assert.equal((await request("/api/mcp/praise", { method: "POST", headers: withKey(), body: { receivedDate: "2026-12-08", text: "x", type: "Medal" } })).status, 400);

    const goals = await (await request("/api/mcp/goals", { headers: withKey() })).json();
    assert.equal(goals.goals[0].title, "Grow automation skills");
    assert.ok(goals.praiseTypes.includes("Recognition award"));
  });
});

test("Settings endpoints turn the connection on and off and show recent activity", async () => {
  await withServer(async ({ request, withKey, key }) => {
    const status = await (await request("/api/tracker/mcp")).json();
    assert.equal(status.enabled, true);
    assert.match(status.serverPath, /mcp[\\/]docket-mcp\.mjs$/);
    assert.equal(status.serverPathExists, true);
    assert.equal(status.apiUrl, "http://127.0.0.1:8787");
    const created = await (await request("/api/tracker/mcp/key", { method: "POST" })).json();
    assert.notEqual(created.key, key);
    assert.equal((await request("/api/mcp/goals", { headers: withKey() })).status, 401, "old key stops working");
    await request("/api/tracker/mcp/key", { method: "DELETE" });
    assert.equal((await (await request("/api/tracker/mcp")).json()).enabled, false);
    assert.equal((await request("/api/mcp/goals", { headers: withKey({ "X-Docket-Mcp-Key": created.key }) })).status, 401);
  });
});

test("the MCP server lists the tools and has no way to post to Jira", async () => {
  await withServer(async ({ apiUrl, key, site }) => {
    const docket = createDocketMcpServer(createDocketClient({
      apiUrl,
      key,
      // The real client reads the site from /api/health; the test server has no health route.
      fetchImpl: (url, options) => (url.endsWith("/api/health")
        ? Promise.resolve(new Response(JSON.stringify({ siteContext: { instanceId: null, generation: "g1" } })))
        : fetch(url, options)),
    }));
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "test", version: "1.0.0" });
    await Promise.all([docket.connect(serverTransport), client.connect(clientTransport)]);
    try {
      const { tools } = await client.listTools();
      assert.deepEqual(tools.map((tool) => tool.name).sort(), [
        "add_todo", "get_issue", "get_my_goals", "get_my_meetings", "get_my_work", "get_week_activity", "log_praise", "log_tracker_entry", "queue_task_update",
      ]);
      assert.ok(!tools.some((tool) => /post|comment|transition/i.test(tool.name)));

      const queued = await client.callTool({ name: "queue_task_update", arguments: { issueKey: "abc-1", text: "Done with the retry fix." } });
      assert.ok(!queued.isError, queued.content?.[0]?.text);
      assert.match(queued.content[0].text, /Nothing was posted to Jira/);
      assert.equal(listUpdates(site)[0].issueKey, "ABC-1");

      const bad = await client.callTool({ name: "log_tracker_entry", arguments: { category: "Yoga", amount: 1 } });
      assert.equal(bad.isError, true);
      assert.match(bad.content[0].text, /No My Tracker category/);
    } finally {
      await client.close();
    }
  });
});

test("the MCP client only talks to this computer and explains a missing key", async () => {
  assert.throws(() => createDocketClient({ apiUrl: "https://example.com", key: "dkt_x" }), /this computer/);
  const client = createDocketClient({ key: "" });
  await assert.rejects(client.call("/api/mcp/goals"), /DOCKET_MCP_KEY is not set/);
  const offline = createDocketClient({ key: "dkt_x", fetchImpl: () => Promise.reject(new Error("ECONNREFUSED")) });
  await assert.rejects(offline.call("/api/mcp/goals"), /Is The Docket open/);
});
