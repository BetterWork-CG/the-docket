import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openTodoDatabase } from "../server/db/todoDatabase.mjs";
import { createCategory, createEntry, getTrackerSummary } from "../server/lib/personalTracker.mjs";
import {
  createGoal,
  defaultGoalPeriod,
  deleteGoal,
  formatGoalsForReport,
  formatProfileForReport,
  getProfile,
  listGoals,
  saveProfile,
  selectGoalsForReport,
  updateGoal,
  validateGoalInput,
} from "../server/lib/personalGoals.mjs";

const withDb = (run) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "goals-"));
  const db = openTodoDatabase(dir);
  try { return run(db); } finally { db.close(); fs.rmSync(dir, { recursive: true, force: true }); }
};

test("goals round-trip with criteria, period and normalized links", () => withDb((db) => {
  const training = createCategory(db, { name: "Certs", unit: "hours" });
  const goal = createGoal(db, {
    title: "Lead the build pipeline migration",
    criteria: "- All services on the new pipeline\n- Runbook published",
    category: "Delivery",
    periodStart: "2027-01-01",
    periodEnd: "2027-12-31",
    links: [{ type: "jira_issue", ref: "abc-12" }, { type: "jira_issue", ref: "ABC-12" }, { type: "tracker_category", ref: training.id }],
  });
  assert.equal(goal.title, "Lead the build pipeline migration");
  assert.deepEqual(goal.links, [{ type: "jira_issue", ref: "ABC-12" }, { type: "tracker_category", ref: String(training.id) }]);
  const updated = updateGoal(db, goal.id, { title: "Lead the pipeline migration", links: [] });
  assert.equal(updated.title, "Lead the pipeline migration");
  assert.equal(updated.criteria, goal.criteria);
  assert.deepEqual(updated.links, []);
  updateGoal(db, goal.id, { archived: true });
  assert.equal(listGoals(db).length, 0);
  assert.equal(listGoals(db, { includeArchived: true }).length, 1);
  deleteGoal(db, goal.id);
  assert.equal(listGoals(db, { includeArchived: true }).length, 0);
}));

test("goal validation rejects bad input with clear messages", () => withDb((db) => {
  assert.throws(() => validateGoalInput({ title: " " }), /Goal is required/);
  assert.throws(() => validateGoalInput({ title: "x", periodStart: "2027-02-01", periodEnd: "2027-01-01" }), /on or before/);
  assert.throws(() => validateGoalInput({ title: "x", links: [{ type: "jira_issue", ref: "not a key" }] }), /not a Jira issue key/);
  assert.throws(() => validateGoalInput({ title: "x", links: [{ type: "web", ref: "x" }] }), /Link type/);
  assert.throws(() => createGoal(db, { title: "x", links: [{ type: "tracker_category", ref: 999 }] }), /no longer exists/);
  const goal = createGoal(db, { title: "x", periodStart: "2027-01-01", periodEnd: "2027-06-30" });
  assert.throws(() => updateGoal(db, goal.id, { periodEnd: "2026-12-31" }), /on or before/);
  assert.throws(() => updateGoal(db, 999, { title: "y" }), /not found/);
}));

test("profile saves, trims and reads back with every field", () => withDb((db) => {
  assert.deepEqual(getProfile(db), { role: "", level: "", team: "", focus: "", growingToward: "" });
  saveProfile(db, { role: " Software engineer ", focus: "Automation", ignored: "x" });
  assert.deepEqual(getProfile(db), { role: "Software engineer", level: "", team: "", focus: "Automation", growingToward: "" });
  assert.throws(() => saveProfile(db, { role: "x".repeat(500) }), /role must be/);
  assert.equal(formatProfileForReport(getProfile(db)), "- Role: Software engineer\n- What I work on: Automation");
  assert.equal(formatProfileForReport({ role: "" }), "");
}));

test("goal report text lists criteria, links and linked tracker progress", () => withDb((db) => {
  const certs = createCategory(db, { name: "Certs", unit: "hours", goalType: "minimum", goalAmount: 40, periodStart: "2027-01-01", periodEnd: "2027-12-31" });
  createEntry(db, { categoryId: certs.id, entryDate: "2027-02-01", amount: 6 });
  const first = createGoal(db, { title: "Earn a cloud certification", criteria: "Pass the exam\n* 40 study hours", category: "Growth", periodStart: "2027-01-01", periodEnd: "2027-12-31", links: [{ type: "tracker_category", ref: certs.id }, { type: "jira_issue", ref: "OPS-7" }] });
  createGoal(db, { title: "Mentor a new teammate" });
  const text = formatGoalsForReport(listGoals(db), { trackerSummary: getTrackerSummary(db, { today: "2027-02-02" }) });
  assert.match(text, /1\. Earn a cloud certification \(Growth\)/);
  assert.match(text, /Period: 2027-01-01 to 2027-12-31/);
  assert.match(text, / {5}- Pass the exam\n {5}- 40 study hours/);
  assert.match(text, /Linked Jira issues: OPS-7/);
  assert.match(text, /Linked tracker item: Certs: 6 of 40 hours/);
  assert.match(text, /2\. Mentor a new teammate\n {3}- Success criteria: none given/);
  assert.doesNotMatch(formatGoalsForReport(listGoals(db)), /Linked tracker item/);
  assert.deepEqual(selectGoalsForReport(db, { ids: [first.id] }).map((goal) => goal.id), [first.id]);
  assert.equal(selectGoalsForReport(db, { ids: [] }).length, 0);
  assert.equal(formatGoalsForReport([]), "");
}));

test("default goal period is the calendar year of today", () => {
  assert.deepEqual(defaultGoalPeriod("2027-05-09"), { periodStart: "2027-01-01", periodEnd: "2027-12-31" });
});
