import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import Database from "better-sqlite3";
import { initDatabase } from "../server/db/schema.mjs";
import { dismissUpdate, editUpdate, listUpdates, queueUpdate, redactSecrets } from "../server/lib/taskUpdates.mjs";
import { registerTaskUpdateRoutes } from "../server/routes/taskUpdateRoutes.mjs";

const siteDb = () => { const db = new Database(":memory:"); initDatabase(db); return db; };

test("secrets are redacted from pasted text and drafts", () => {
  const text = redactSecrets([
    "Authorization: Bearer abcdefghijklmnop1234",
    "api_key=sk-live-123456",
    "password: \"hunter22\"",
    "pushed with ghp_abcdefghijklmnopqrstuvwxyz0123",
    "token glpat-abcdefghijklmnopqrstu",
    "AKIAABCDEFGHIJKLMNOP",
    "fix: handle retries in sync job",
  ].join("\n"));
  assert.doesNotMatch(text, /abcdefghijklmnop1234|sk-live|hunter22|ghp_|glpat-|AKIAABCD/);
  assert.match(text, /fix: handle retries in sync job/);
});

test("queue, edit and dismiss keep review-before-post states", () => {
  const db = siteDb();
  const update = queueUpdate(db, { issueKey: "abc-7", draftText: "Merged the retry fix. token=abc123", source: "mcp", sourceLabel: "Claude Code" });
  assert.equal(update.issueKey, "ABC-7");
  assert.equal(update.status, "pending");
  assert.match(update.draftText, /token=\[redacted\]/);
  assert.throws(() => queueUpdate(db, { issueKey: "nope", draftText: "x" }), /issue key/);
  assert.throws(() => queueUpdate(db, { issueKey: "ABC-1", draftText: " " }), /empty/);
  assert.throws(() => queueUpdate(db, { issueKey: "ABC-1", draftText: "x", source: "email" }), /Unknown update source/);
  assert.equal(editUpdate(db, update.id, { draftText: "Edited" }).draftText, "Edited");
  dismissUpdate(db, update.id);
  assert.equal(listUpdates(db).length, 0);
  assert.throws(() => editUpdate(db, update.id, { draftText: "again" }), /waiting for review/);
});

const withServer = async (run, { jiraOk = true } = {}) => {
  const db = siteDb();
  const calls = [];
  const app = express();
  app.use(express.json());
  registerTaskUpdateRoutes(app, {
    getDb: () => db,
    ensureEnvOrRespond: () => true,
    jiraRequest: async (options) => {
      calls.push(options);
      if (options.method === "POST") return jiraOk ? { ok: true, status: 201, data: { id: "10001" } } : { ok: false, status: 403, data: { errorMessages: ["No permission"] } };
      if (options.pathWithQuery.includes("MISSING-1")) return { ok: false, status: 404, data: {} };
      return { ok: true, data: { fields: { summary: "Retry sync job", status: { name: "In Progress" } } } };
    },
    jiraMultipartRequest: async () => assert.fail("no images"),
    resolveJiraAttachmentMediaId: async () => "",
    completeNarrative: async ({ context }) => { calls.push({ ai: context }); return "Merged the retry fix; next is a load test."; },
  });
  const server = await new Promise((resolve) => { const listener = app.listen(0, "127.0.0.1", () => resolve(listener)); });
  const request = (url, options) => fetch(`http://127.0.0.1:${server.address().port}${url}`, options);
  try { await run({ db, request, calls }); } finally { await new Promise((resolve) => server.close(resolve)); db.close(); }
};
const json = (method, body) => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

test("draft calls the AI with the issue and redacted paste, then waits for Post", async () => {
  await withServer(async ({ request, calls }) => {
    const res = await request("/api/updates/draft", json("POST", { issueKey: "abc-1", pasted: "a1b2 fix retry\npassword=secret1" }));
    assert.equal(res.status, 201);
    const draft = await res.json();
    assert.equal(draft.status, "pending");
    assert.equal(draft.issueSummary, "Retry sync job");
    const aiCall = calls.find((call) => call.ai);
    assert.match(aiCall.ai, /Issue: ABC-1 Retry sync job \(status: In Progress\)/);
    assert.doesNotMatch(aiCall.ai, /secret1/);
    assert.ok(!calls.some((call) => call.method === "POST"), "nothing posted to Jira yet");

    assert.equal((await request("/api/updates/draft", json("POST", { issueKey: "MISSING-1", pasted: "x" }))).status, 404);
    assert.equal((await request("/api/updates/draft", json("POST", { issueKey: "ABC-1", pasted: "" }))).status, 400);

    const posted = await (await request(`/api/updates/${draft.id}/post`, json("POST", { draftText: "Final text" }))).json();
    assert.equal(posted.status, "posted");
    assert.equal(posted.draftText, "Final text");
    const jiraPost = calls.find((call) => call.method === "POST");
    assert.match(jiraPost.pathWithQuery, /\/rest\/api\/3\/issue\/ABC-1\/comment/);
    assert.equal((await request(`/api/updates/${draft.id}/post`, json("POST", {}))).status, 400);
  });
});

test("a refused Jira post leaves the update pending", async () => {
  await withServer(async ({ request, db }) => {
    const queued = await (await request("/api/updates", json("POST", { issueKey: "ABC-2", draftText: "Done", source: "mcp", sourceLabel: "Copilot" }))).json();
    assert.equal(queued.sourceLabel, "Copilot");
    const res = await request(`/api/updates/${queued.id}/post`, json("POST", {}));
    assert.equal(res.status, 502);
    assert.match((await res.json()).error, /No permission/);
    assert.equal(listUpdates(db)[0].status, "pending");
  }, { jiraOk: false });
});
