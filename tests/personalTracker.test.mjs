import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { openTodoDatabase } from "../server/db/todoDatabase.mjs";
import {
  computeCategoryStatus,
  createCategory,
  createEntry,
  getTrackerSummary,
  listCategories,
} from "../server/lib/personalTracker.mjs";

const tempDir = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tracker-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};

const yearGoal = (goal_type, goal_amount) => ({
  goal_type, goal_amount, period_start: "2027-01-01", period_end: "2027-12-31",
});

test("opening the personal database creates tracker tables and seeds defaults once", (t) => {
  const dir = tempDir(t);
  let db = openTodoDatabase(dir);
  assert.deepEqual(listCategories(db).map((c) => c.name), ["Training", "Time off"]);
  db.prepare("DELETE FROM tracker_categories").run();
  db.close();
  db = openTodoDatabase(dir);
  t.after(() => db.close());
  assert.equal(listCategories(db).length, 0, "deleted defaults are not reseeded");
});

test("to-dos created before the upgrade are shown on Task Management", (t) => {
  const dir = tempDir(t);
  const old = new Database(path.join(dir, "personal-todos.sqlite"));
  old.exec(`CREATE TABLE todos (id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL DEFAULT '',
    priority INTEGER NOT NULL DEFAULT 3, due_date TEXT NOT NULL DEFAULT '', done INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, completed_at TEXT NOT NULL DEFAULT '', client_id TEXT UNIQUE)`);
  old.prepare("INSERT INTO todos (text) VALUES ('older')").run();
  old.close();
  const db = openTodoDatabase(dir);
  t.after(() => db.close());
  assert.equal(db.prepare("SELECT show_on_task_management FROM todos").get().show_on_task_management, 1);
});

test("minimum goals report pace, met and missed", () => {
  const behind = computeCategoryStatus(yearGoal("minimum", 40), { periodTotal: 10, today: "2027-07-02" });
  assert.equal(behind.status, "behind");
  assert.ok(Math.abs(behind.expected - 20) < 0.2, `expected ${behind.expected}`);
  assert.ok(Math.abs(behind.delta + 10) < 0.2);
  assert.equal(computeCategoryStatus(yearGoal("minimum", 40), { periodTotal: 25, today: "2027-07-02" }).status, "on_track");
  assert.equal(computeCategoryStatus(yearGoal("minimum", 40), { periodTotal: 40, today: "2027-07-02" }).status, "met");
  const missed = computeCategoryStatus(yearGoal("minimum", 40), { periodTotal: 30, today: "2028-01-05" });
  assert.equal(missed.status, "missed");
  assert.equal(missed.periodState, "ended");
  assert.equal(missed.delta, -10);
});

test("limit goals report allowance use", () => {
  assert.equal(computeCategoryStatus(yearGoal("limit", 120), { periodTotal: 70, today: "2027-07-02" }).status, "ahead_of_pace");
  assert.equal(computeCategoryStatus(yearGoal("limit", 120), { periodTotal: 50, today: "2027-07-02" }).status, "within");
  const over = computeCategoryStatus(yearGoal("limit", 120), { periodTotal: 130, today: "2027-07-02" });
  assert.equal(over.status, "over_limit");
  assert.equal(over.delta, 10);
});

test("incomplete or degenerate goals never produce NaN", () => {
  const noAmount = computeCategoryStatus({ ...yearGoal("minimum", null) }, { periodTotal: 5, today: "2027-07-02" });
  assert.equal(noAmount.hasGoal, false);
  assert.equal(noAmount.status, "none");
  const oneDay = computeCategoryStatus({ goal_type: "minimum", goal_amount: 8, period_start: "2027-03-01", period_end: "2027-03-01" }, { periodTotal: 0, today: "2027-03-01" });
  assert.ok(Number.isFinite(oneDay.expected));
  assert.equal(oneDay.expected, 8);
  const upcoming = computeCategoryStatus(yearGoal("minimum", 40), { periodTotal: 0, today: "2026-12-01" });
  assert.equal(upcoming.status, "not_started");
  assert.equal(upcoming.periodState, "upcoming");
  assert.equal(upcoming.expected, 0);
});

test("category names are unique regardless of case and summary sums fractional hours", (t) => {
  const db = openTodoDatabase(tempDir(t));
  t.after(() => db.close());
  assert.throws(() => createCategory(db, { name: "training" }), (error) => error.status === 400);
  const mentoring = createCategory(db, { name: "Mentoring", unit: "sessions", goalType: "minimum", goalAmount: 6, periodStart: "2027-01-01", periodEnd: "2027-12-31" });
  createEntry(db, { categoryId: mentoring.id, entryDate: "2027-02-01", amount: 1.5 });
  createEntry(db, { categoryId: mentoring.id, entryDate: "2027-02-02", amount: 0.25 });
  createEntry(db, { categoryId: mentoring.id, entryDate: "2026-12-31", amount: 4 });
  const row = getTrackerSummary(db, { today: "2027-03-01" }).find((r) => r.category.name === "Mentoring");
  assert.equal(row.periodTotal, 1.75);
  assert.equal(row.allTimeTotal, 5.75);
  assert.equal(row.yearTotal, 1.75);
});

test("report context covers the report window and goal progress", async (t) => {
  const { buildTrackerReportContext, updateCategory } = await import("../server/lib/personalTracker.mjs");
  const db = openTodoDatabase(tempDir(t));
  t.after(() => db.close());
  const [training] = listCategories(db);
  updateCategory(db, training.id, { goalAmount: 40, periodStart: "2027-01-01", periodEnd: "2027-12-31" });
  createEntry(db, { categoryId: training.id, entryDate: "2027-07-10", amount: 2, note: "recent course" });
  createEntry(db, { categoryId: training.id, entryDate: "2027-03-01", amount: 5, note: "older course" });
  const oneOnOne = buildTrackerReportContext(db, { reportType: "one_on_one", today: "2027-07-15" });
  assert.match(oneOnOne, /## Personal tracking/);
  assert.match(oneOnOne, /7 of 40 hours/);
  assert.match(oneOnOne, /recent course/);
  assert.doesNotMatch(oneOnOne, /older course/);
  const pwb = buildTrackerReportContext(db, { reportType: "pwb", pwbPeriod: "mid_year", today: "2027-07-15" });
  assert.match(pwb, /older course/);
});
