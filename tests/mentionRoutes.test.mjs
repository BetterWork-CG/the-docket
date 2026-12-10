import { describe, it } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import Database from "better-sqlite3";
import { initDatabase } from "../server/db/schema.mjs";
import { registerMentionRoutes } from "../server/routes/mentionRoutes.mjs";

const ME = "acct-me";
const recent = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
const body = { type: "doc", version: 1, content: [{ type: "paragraph", content: [{ type: "mention", attrs: { id: ME, text: "@Me" } }] }] };

describe("mention routes", () => {
  const withServer = async (testFn) => {
    const app = express();
    app.use(express.json());
    const db = new Database(":memory:");
    initDatabase(db);
    registerMentionRoutes(app, {
      getDb: () => db,
      ensureEnvOrRespond: () => true,
      resolveCurrentJiraUser: async () => ({ accountId: ME, displayName: "Me" }),
      runJiraSearchRequest: async () => ({ ok: true, data: { isLast: true, issues: [
        { key: "ABC-1", fields: { summary: "One", status: { name: "To Do" }, updated: recent } },
      ] } }),
      jiraRequest: async () => ({ ok: true, data: { comments: [
        { id: "5", created: recent, author: { accountId: "acct-other", displayName: "Pat" }, body },
      ] } }),
    });
    const server = await new Promise((resolve) => {
      const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
    });
    const request = (pathname, options) => fetch(`http://127.0.0.1:${server.address().port}${pathname}`, options);
    try {
      return await testFn({ request });
    } finally {
      await new Promise((resolve) => server.close(resolve));
      db.close();
    }
  };

  it("lists mentions and remembers seen marks", async () => {
    await withServer(async ({ request }) => {
      let response = await request("/api/jira/mentions?days=7");
      assert.equal(response.status, 200);
      let data = await response.json();
      assert.equal(data.days, 7);
      assert.deepEqual(data.items.map((item) => [item.id, item.seen]), [["ABC-1:comment:5", false]]);

      response = await request("/api/jira/mentions/seen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: ["ABC-1:comment:5"] }),
      });
      assert.equal(response.status, 200);

      data = await (await request("/api/jira/mentions")).json();
      assert.equal(data.items[0].seen, true);

      await request("/api/jira/mentions/seen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: ["ABC-1:comment:5"], seen: false }),
      });
      data = await (await request("/api/jira/mentions")).json();
      assert.equal(data.items[0].seen, false);
    });
  });

  it("rejects an empty seen request", async () => {
    await withServer(async ({ request }) => {
      const response = await request("/api/jira/mentions/seen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [] }),
      });
      assert.equal(response.status, 400);
    });
  });
});
