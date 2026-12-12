import assert from "node:assert/strict";
import { test } from "node:test";
import Database from "better-sqlite3";
import express from "express";
import { once } from "node:events";
import { initDatabase } from "../server/db/schema.mjs";
import { registerReportRoutes } from "../server/routes/reportRoutes.mjs";
import { insertGeneratedReport } from "../server/lib/reportArchive.mjs";

const setup = async (t) => {
  const db = new Database(":memory:");
  initDatabase(db);
  const app = express();
  app.use(express.json());
  registerReportRoutes(app, { getDb: () => db, jiraRequest: () => assert.fail("no Jira call expected") });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => { await new Promise((resolve) => server.close(resolve)); db.close(); });
  const url = `http://127.0.0.1:${server.address().port}`;
  const patch = (id, body) => fetch(`${url}/api/reports/archive/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { db, patch };
};

test("Save report renames, keeps edits and marks the report as saved", async (t) => {
  const { db, patch } = await setup(t);
  const id = insertGeneratedReport(db, { source: "work_week", reportType: "work_week_pwb_review", label: "All my assigned work", content: "## Draft", meta: { pwbPeriod: "quarterly" } });
  const response = await patch(id, { label: "Q4 PWB self-assessment", content: "## Final\n\nEdited text", saved: true });
  assert.equal(response.status, 200);
  const { item } = await response.json();
  assert.equal(item.label, "Q4 PWB self-assessment");
  assert.equal(item.content, "## Final\n\nEdited text");
  assert.equal(item.meta.savedByUser, true);
  assert.equal(item.meta.pwbPeriod, "quarterly");
  assert.ok(item.meta.editedAt);
});

test("Save report rejects empty names, empty content, unknown ids and empty updates", async (t) => {
  const { db, patch } = await setup(t);
  const id = insertGeneratedReport(db, { source: "work_week", reportType: "work_week_pwb_review", label: "x", content: "y" });
  assert.equal((await patch(id, { label: "  " })).status, 400);
  assert.equal((await patch(id, { content: "" })).status, 400);
  assert.equal((await patch(id, {})).status, 400);
  assert.equal((await patch(999, { saved: true })).status, 404);
  assert.equal(db.prepare("SELECT label FROM generated_reports WHERE id = ?").get(id).label, "x");
});

test("Past Reports lists PWB, 1:1 and Week in review under Task Management, and Delete all keeps saved ones", async (t) => {
  const { db } = await setup(t);
  const { listGeneratedReports, deleteGeneratedReportsBySource, updateGeneratedReport } = await import("../server/lib/reportArchive.mjs");
  const add = (reportType, label) => insertGeneratedReport(db, { source: "work_week", reportType, label, content: label });
  const pwbDraft = add("work_week_pwb_review", "PWB draft");
  const pwbSaved = add("work_week_pwb_review", "PWB saved");
  add("work_week_one_on_one", "1:1");
  add("week_in_review", "Week of 2026-12-07");
  add("work_week_project_report", "Status");
  insertGeneratedReport(db, { source: "dashboard", reportType: "flow_report", label: "Flow", content: "x" });
  updateGeneratedReport(db, pwbSaved, { saved: true });

  const types = listGeneratedReports(db, { source: "work_week" }).map((item) => item.label).sort();
  assert.deepEqual(types, ["1:1", "PWB draft", "PWB saved", "Status", "Week of 2026-12-07"]);

  assert.equal(deleteGeneratedReportsBySource(db, { source: "work_week" }), 3);
  const left = listGeneratedReports(db, { source: "work_week" }).map((item) => item.label).sort();
  assert.deepEqual(left, ["PWB saved", "Week of 2026-12-07"]);
  assert.equal(listGeneratedReports(db, { source: "dashboard" }).length, 1);
  assert.equal(db.prepare("SELECT count(*) AS n FROM generated_reports WHERE id = ?").get(pwbDraft).n, 0);
});

test("Past Reports views: My Metrics reports, Task Management, Metrics and All", async (t) => {
  const { db } = await setup(t);
  const { listGeneratedReports, deleteGeneratedReportsBySource } = await import("../server/lib/reportArchive.mjs");
  const add = (source, reportType, label, meta = {}) => insertGeneratedReport(db, { source, reportType, label, content: label, meta });
  add("work_week", "work_week_pwb_review", "PWB");
  add("work_week", "work_week_one_on_one", "1:1");
  add("work_week", "work_week_project_report", "Status");
  add("work_week", "week_in_review", "Week");
  add("work_week", "week_plan", "Plan");
  add("work_week", "some_future_type", "Future");
  add("dashboard", "flow_report", "My flow", { savedFrom: "my_metrics" });
  add("dashboard", "flow_report", "Team flow", { savedFrom: "metrics" });
  add("dashboard", "dashboard_report", "Dashboard");
  add("adhoc", "chat_response", "Chat");
  const labels = (source) => listGeneratedReports(db, { source }).map((item) => item.label).sort();

  assert.deepEqual(labels("my_metrics"), ["1:1", "My flow", "PWB", "Status", "Week"]);
  assert.deepEqual(labels("task_management"), ["Future", "Plan"]);
  assert.deepEqual(labels("dashboard"), ["Dashboard", "Team flow"]);
  assert.equal(labels("all").length, 10);

  deleteGeneratedReportsBySource(db, { source: "task_management" });
  assert.deepEqual(labels("task_management"), []);
  assert.equal(labels("my_metrics").length, 5);
});

test("Delete all refuses the All reports view", async (t) => {
  const db = new Database(":memory:");
  initDatabase(db);
  const app = express();
  app.use(express.json());
  registerReportRoutes(app, { getDb: () => db, jiraRequest: () => assert.fail("no Jira") });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => { await new Promise((resolve) => server.close(resolve)); db.close(); });
  insertGeneratedReport(db, { source: "work_week", reportType: "work_week_pwb_review", label: "x", content: "x" });
  const url = `http://127.0.0.1:${server.address().port}/api/reports/archive`;
  assert.equal((await fetch(`${url}?source=all`, { method: "DELETE" })).status, 400);
  assert.equal(db.prepare("SELECT count(*) AS n FROM generated_reports").get().n, 1);
  assert.equal((await fetch(`${url}?source=my_metrics`, { method: "DELETE" })).status, 200);
});
