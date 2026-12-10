import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import ExcelJS from "exceljs";
import { openTodoDatabase } from "../server/db/todoDatabase.mjs";
import { registerTodoRoutes } from "../server/routes/todoRoutes.mjs";
import { registerTrackerRoutes } from "../server/routes/trackerRoutes.mjs";

const withServer = async (run) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tracker-route-"));
  const db = openTodoDatabase(dir);
  const app = express();
  app.use(express.json());
  // A site switch in progress would reject site-scoped routes; personal routes must not care.
  const blockedSiteOperation = () => (_req, res) => res.status(409).json({ error: "synthetic site switch" });
  registerTodoRoutes(app, { getDb: () => db, withSiteOperation: blockedSiteOperation });
  registerTrackerRoutes(app, { getDb: () => db, withSiteOperation: blockedSiteOperation });
  const server = await new Promise((resolve) => { const listener = app.listen(0, "127.0.0.1", () => resolve(listener)); });
  const request = (url, options) => fetch(`http://127.0.0.1:${server.address().port}${url}`, options);
  try { await run({ db, request }); }
  finally { await new Promise((resolve) => server.close(resolve)); db.close(); fs.rmSync(dir, { recursive: true, force: true }); }
};
const json = (method, body) => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

test("categories and fractional entries round-trip into the summary", async () => {
  await withServer(async ({ request }) => {
    const created = await request("/api/tracker/categories", json("POST", {
      name: "Mentoring", unit: "sessions", goalType: "minimum", goalAmount: 6, periodStart: "2027-01-01", periodEnd: "2027-12-31",
    }));
    assert.equal(created.status, 201);
    const category = await created.json();
    assert.equal(category.unit, "sessions");
    const entry = await request("/api/tracker/entries", json("POST", { categoryId: category.id, entryDate: "2027-03-01", amount: 1.5, note: "pairing" }));
    assert.equal(entry.status, 201);
    const { items } = await (await request("/api/tracker/summary?today=2027-03-02")).json();
    const row = items.find((item) => item.category.id === category.id);
    assert.equal(row.periodTotal, 1.5);
    assert.equal(row.hasGoal, true);
  });
});

test("invalid entries are rejected with 400", async () => {
  await withServer(async ({ request }) => {
    const { items } = await (await request("/api/tracker/categories")).json();
    const categoryId = items[0].id;
    for (const body of [
      { categoryId, entryDate: "2027-03-01", amount: 0 },
      { categoryId, entryDate: "2027-03-01", amount: -1 },
      { categoryId, entryDate: "2027-03-01", amount: "abc" },
      { categoryId, entryDate: "2027-03-01", amount: "" },
      { categoryId: 9999, entryDate: "2027-03-01", amount: 1 },
      { entryDate: "2027-03-01", amount: 1 },
      { categoryId, entryDate: "2027-02-30", amount: 1 },
    ]) {
      const response = await request("/api/tracker/entries", json("POST", body));
      assert.equal(response.status, 400, JSON.stringify(body));
    }
  });
});

test("deleting a category with entries archives it instead", async () => {
  await withServer(async ({ request }) => {
    const { items } = await (await request("/api/tracker/categories")).json();
    const [training, timeOff] = items;
    await request("/api/tracker/entries", json("POST", { categoryId: training.id, entryDate: "2027-03-01", amount: 2 }));
    assert.deepEqual(await (await request(`/api/tracker/categories/${training.id}`, { method: "DELETE" })).json(), { result: "archived" });
    assert.deepEqual(await (await request(`/api/tracker/categories/${timeOff.id}`, { method: "DELETE" })).json(), { result: "deleted" });
    assert.equal((await (await request("/api/tracker/categories")).json()).items.length, 0);
    const all = (await (await request("/api/tracker/categories?includeArchived=1")).json()).items;
    assert.deepEqual(all.map((c) => [c.name, c.archived]), [["Training", true]]);
    const summaryAll = (await (await request("/api/tracker/summary?includeArchived=1")).json()).items;
    assert.deepEqual(summaryAll.map((row) => [row.category.name, row.category.archived]), [["Training", true]]);
    assert.equal((await (await request("/api/tracker/summary")).json()).items.length, 0);
    const restored = await (await request(`/api/tracker/categories/${training.id}`, json("PUT", { archived: false }))).json();
    assert.equal(restored.archived, false);
  });
});

test("to-do visibility is kept per item; new to-dos are shown", async () => {
  await withServer(async ({ request }) => {
    const a = await (await request("/api/todos", json("POST", { text: "a" }))).json();
    const b = await (await request("/api/todos", json("POST", { text: "b", showOnTaskManagement: false }))).json();
    assert.equal(a.showOnTaskManagement, true);
    assert.equal(b.showOnTaskManagement, false);
    await request(`/api/todos/${a.id}`, json("PUT", { showOnTaskManagement: false }));
    await request(`/api/todos/${b.id}`, json("PUT", { text: "b edited" }));
    const items = (await (await request("/api/todos")).json()).items;
    assert.deepEqual(Object.fromEntries(items.map((t) => [t.text, t.showOnTaskManagement])), { a: false, "b edited": false });
    await request(`/api/todos/${a.id}`, json("PUT", { showOnTaskManagement: true }));
    assert.equal((await (await request("/api/todos")).json()).items.find((t) => t.id === a.id).showOnTaskManagement, true);
  });
});

test("export returns a workbook with Summary, Entries and Praise & feedback sheets", async () => {
  await withServer(async ({ request }) => {
    const { items } = await (await request("/api/tracker/categories")).json();
    const training = items[0];
    await request(`/api/tracker/categories/${training.id}`, json("PUT", { goalAmount: 40, periodStart: "2027-01-01", periodEnd: "2027-12-31" }));
    await request("/api/tracker/entries", json("POST", { categoryId: training.id, entryDate: "2027-05-02", amount: 3, note: "course B" }));
    await request("/api/tracker/entries", json("POST", { categoryId: training.id, entryDate: "2027-02-10", amount: 1.5, note: "course A" }));
    await request("/api/tracker/entries", json("POST", { categoryId: training.id, entryDate: "2026-12-01", amount: 9 }));
    assert.equal((await request("/api/tracker/export", json("POST", { from: "2027-06-01", to: "2027-01-01" }))).status, 400);
    const response = await request("/api/tracker/export", json("POST", { from: "2027-01-01", to: "2027-12-31", categoryIds: [training.id], today: "2027-07-02" }));
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-disposition"), /my-tracker-2027-01-01-to-2027-12-31\.xlsx/);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(Buffer.from(await response.arrayBuffer()));
    assert.deepEqual(book.worksheets.map((s) => s.name), ["Summary", "Entries", "Praise & feedback"]);
    const summary = book.getWorksheet("Summary");
    assert.deepEqual(summary.getRow(1).values.slice(1), ["Category", "Unit", "Goal type", "Goal", "Goal period", "Total in range", "Goal-period progress", "Status"]);
    assert.deepEqual(summary.getRow(2).values.slice(1, 7), ["Training", "hours", "Reach at least", 40, "2027-01-01 to 2027-12-31", 4.5]);
    assert.match(summary.getRow(2).getCell(8).value, /Behind pace/);
    const entries = book.getWorksheet("Entries");
    assert.deepEqual(entries.getRow(1).values.slice(1), ["Date", "Category", "Amount", "Unit", "Note"]);
    assert.ok(entries.getRow(2).getCell(1).value instanceof Date);
    assert.equal(entries.getRow(2).getCell(5).value, "course A");
    assert.equal(entries.getRow(2).getCell(3).value, 1.5);
    assert.equal(entries.rowCount, 3);
    assert.equal(entries.views[0].state, "frozen");
    assert.ok(entries.autoFilter);
  });
});

test("goals and profile routes round-trip and validate", async () => {
  await withServer(async ({ request }) => {
    const created = await request("/api/tracker/goals", json("POST", { title: "Improve on-call runbooks", criteria: "5 runbooks updated", links: [{ type: "jira_issue", ref: "ops-1" }] }));
    assert.equal(created.status, 201);
    const goal = await created.json();
    assert.deepEqual(goal.links, [{ type: "jira_issue", ref: "OPS-1" }]);
    const bad = await request("/api/tracker/goals", json("POST", { title: "" }));
    assert.equal(bad.status, 400);
    assert.match((await bad.json()).error, /Goal is required/);
    const put = await request(`/api/tracker/goals/${goal.id}`, json("PUT", { criteria: "6 runbooks updated" }));
    assert.equal((await put.json()).criteria, "6 runbooks updated");
    assert.equal((await (await request("/api/tracker/goals")).json()).items.length, 1);
    assert.equal((await request(`/api/tracker/goals/${goal.id}`, { method: "DELETE" })).status, 200);
    assert.equal((await request(`/api/tracker/goals/${goal.id}`, { method: "DELETE" })).status, 404);

    const saved = await request("/api/tracker/profile", json("PUT", { role: "Engineer", growingToward: "Tech lead" }));
    assert.equal((await saved.json()).role, "Engineer");
    const profile = await (await request("/api/tracker/profile")).json();
    assert.equal(profile.growingToward, "Tech lead");
    assert.equal(profile.team, "");
  });
});

test("praise routes round-trip and the export gets a Praise & feedback sheet", async () => {
  await withServer(async ({ request }) => {
    const { items: types } = await (await request("/api/tracker/praise-types")).json();
    const created = await request("/api/tracker/praise", json("POST", { receivedDate: "2027-04-02", typeId: types[0].id, fromName: "Lee", text: "Thank you for jumping in" }));
    assert.equal(created.status, 201);
    const entry = await created.json();
    const bad = await request("/api/tracker/praise", json("POST", { typeId: types[0].id, text: "x" }));
    assert.equal(bad.status, 400);
    assert.equal((await (await request("/api/tracker/praise?from=2027-04-01&to=2027-04-30")).json()).items.length, 1);
    assert.equal((await (await request(`/api/tracker/praise?typeId=${types[1].id}`)).json()).items.length, 0);
    const put = await request(`/api/tracker/praise/${entry.id}`, json("PUT", { fromName: "Lee K." }));
    assert.equal((await put.json()).fromName, "Lee K.");
    const typeRes = await request("/api/tracker/praise-types", json("POST", { name: "Kudos board" }));
    assert.equal(typeRes.status, 201);

    const exported = await request("/api/tracker/export", json("POST", { from: "2027-01-01", to: "2027-12-31" }));
    assert.equal(exported.status, 200);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(Buffer.from(await exported.arrayBuffer()));
    const sheet = book.getWorksheet("Praise & feedback");
    assert.ok(sheet);
    assert.equal(sheet.getRow(2).getCell(3).value, "Lee K.");
    assert.equal(sheet.getRow(2).getCell(4).value, "Thank you for jumping in");

    assert.equal((await request(`/api/tracker/praise/${entry.id}`, { method: "DELETE" })).status, 200);
  });
});
