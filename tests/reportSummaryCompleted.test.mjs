import { test } from "node:test";
import assert from "node:assert/strict";
import { buildCompletedList, buildSummaryFromIssues } from "../src/Pages/reportSummary.js";

const issue = (key, status, extra = {}) => ({ key, fields: { summary: `${key} summary`, status: { name: status }, issuetype: { name: "Story" }, ...extra } });

test("completed list keeps closed issues, newest resolved first, with parent", () => {
  const issues = [
    issue("ABC-1", "Done", { resolutiondate: "2027-02-01T10:00:00.000+0000" }),
    issue("ABC-2", "In Progress"),
    issue("ABC-3", "Closed", { resolutiondate: "2027-03-05T10:00:00.000+0000", parent: { key: "ABC-100", fields: { summary: "Migration" } } }),
    issue("ABC-4", "Resolved", { updated: "2027-01-10T00:00:00.000+0000" }),
  ];
  const list = buildCompletedList(issues);
  assert.deepEqual(list.map((item) => item.key), ["ABC-3", "ABC-1", "ABC-4"]);
  assert.equal(list[0].resolved, "2027-03-05");
  assert.equal(list[0].parent, "ABC-100 Migration");
  assert.equal(list[2].resolved, "2027-01-10");
  assert.equal(buildCompletedList(issues, undefined, 1).length, 1);
  const summary = buildSummaryFromIssues(issues, {}, {});
  assert.equal(summary.completed.length, 3);
  assert.equal(summary.closed, 3);
});
