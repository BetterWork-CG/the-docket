import { test } from "node:test";
import assert from "node:assert/strict";
import { formatTrackerText, oneLiner, reportWindow, statusLabel } from "../shared/trackerText.mjs";

const training = {
  category: { id: 1, name: "Training", unit: "hours", goalType: "minimum", goalAmount: 40, periodStart: "2027-01-01", periodEnd: "2027-12-31", archived: false },
  hasGoal: true, goalAmount: 40, periodTotal: 12, expected: 15, status: "behind", delta: -3, yearTotal: 12,
};
const timeOff = {
  category: { id: 2, name: "Time off", unit: "hours", goalType: "limit", goalAmount: 120, periodStart: "2027-01-01", periodEnd: "2027-12-31", archived: false },
  hasGoal: true, goalAmount: 120, periodTotal: 56, expected: 60, status: "within", delta: 64, yearTotal: 56,
};
const reading = { category: { id: 3, name: "Reading", unit: "books", goalType: "none", archived: false }, hasGoal: false, status: "none", yearTotal: 2 };

test("formatTrackerText lists goal, progress, status and caps entries", () => {
  const entries = Array.from({ length: 52 }, (_, i) => ({ id: i, categoryId: 1, entryDate: `2027-02-${String((i % 28) + 1).padStart(2, "0")}`, amount: 0.5, note: i === 0 ? "intro course" : "" }));
  const text = formatTrackerText([training, reading], entries, { from: "2027-01-01", to: "2027-07-01" });
  assert.match(text, /### Training/);
  assert.match(text, /12 of 40 hours/);
  assert.match(text, /Behind pace by 3 hours/);
  assert.match(text, /intro course/);
  assert.match(text, /…and 2 more/);
  assert.match(text, /### Reading[\s\S]*2 books this year/);
});

test("statusLabel covers allowance wording", () => {
  assert.equal(statusLabel(timeOff), "Within allowance, 64 hours left");
  assert.equal(statusLabel({ ...timeOff, status: "over_limit", delta: 10 }), "Over limit by 10 hours");
});

test("oneLiner summarizes goal categories only", () => {
  assert.equal(oneLiner([training, timeOff, reading]), "Training 12 of 40 h, behind pace · Time off 56 of 120 h");
  assert.equal(oneLiner([reading]), "");
});

test("reportWindow follows the report type", () => {
  assert.deepEqual(reportWindow("pwb", "quarterly", "2027-07-15"), { from: "2027-04-15", to: "2027-07-15" });
  assert.deepEqual(reportWindow("pwb", "mid_year", "2027-08-31"), { from: "2027-02-28", to: "2027-08-31" });
  assert.deepEqual(reportWindow("pwb", "yearly", "2027-07-15"), { from: "2026-07-15", to: "2027-07-15" });
  assert.deepEqual(reportWindow("one_on_one", undefined, "2027-07-15"), { from: "2027-07-02", to: "2027-07-15" });
});
