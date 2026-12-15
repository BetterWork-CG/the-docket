import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { initDatabase } from "../server/db/schema.mjs";
import { openTodoDatabase } from "../server/db/todoDatabase.mjs";
import { createCategory, createEntry } from "../server/lib/personalTracker.mjs";
import { createGoal } from "../server/lib/personalGoals.mjs";
import { createPraise, listPraiseTypes } from "../server/lib/personalPraise.mjs";
import {
  buildActivityJql,
  buildEndOfDayMarkdown,
  buildWeekInReviewMarkdown,
  collectJiraActivity,
  validateRange,
  weekRange,
} from "../server/lib/workActivity.mjs";
import { registerReviewRoutes } from "../server/routes/reviewRoutes.mjs";

const ME = "acct-me";
const issue = (key, summary, status, extra = {}) => ({ key, fields: { summary, status: { name: status, statusCategory: { key: status === "Done" ? "done" : "indeterminate" } }, issuetype: { name: "Task" }, ...extra } });
const adf = (text) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

const fakeJira = () => {
  const searches = [];
  const runJiraSearchRequest = async (jql) => {
    searches.push(jql);
    if (jql.includes("resolved >=")) return { ok: true, data: { issues: [issue("ABC-1", "Ship the cutover", "Done", { resolutiondate: "2027-03-03T10:00:00.000+0000", parent: { key: "ABC-100", fields: { summary: "Migration" } } })] } };
    if (jql.includes("status CHANGED")) return { ok: true, data: { issues: [issue("ABC-1", "Ship the cutover", "Done"), issue("ABC-2", "Write the runbook", "In Review")] } };
    if (jql.includes("updatedBy")) return { ok: true, data: { issues: [issue("ABC-1", "Ship the cutover", "Done"), issue("ABC-3", "Help QA", "Open")] } };
    if (jql.includes("resolution IS EMPTY ORDER")) return { ok: true, data: { issues: [issue("ABC-2", "Write the runbook", "In Review"), issue("ABC-4", "Vendor access", "Blocked")] } };
    return { ok: false, data: { errorMessages: ["bad jql"] } };
  };
  const jiraRequest = async ({ pathWithQuery }) => {
    if (pathWithQuery.includes("ABC-3")) {
      return { ok: true, data: { comments: [
        { author: { accountId: ME }, created: "2027-03-02T09:00:00.000+0000", body: adf("Reproduced and sent logs to QA") },
        { author: { accountId: "someone" }, created: "2027-03-02T10:00:00.000+0000", body: adf("thanks") },
        { author: { accountId: ME }, created: "2027-02-20T10:00:00.000+0000", body: adf("old") },
      ] } };
    }
    return { ok: true, data: { comments: [] } };
  };
  return { searches, runJiraSearchRequest, jiraRequest };
};

test("week range is Monday to Sunday and ranges are bounded", () => {
  assert.deepEqual(weekRange("2027-03-03"), { from: "2027-03-01", to: "2027-03-07" });
  assert.deepEqual(weekRange("2027-03-07"), { from: "2027-03-01", to: "2027-03-07" });
  assert.deepEqual(weekRange("2027-03-01"), { from: "2027-03-01", to: "2027-03-07" });
  assert.throws(() => weekRange("March"), /YYYY-MM-DD/);
  assert.throws(() => validateRange({ from: "2027-03-02", to: "2027-03-01" }), /on or before/);
  assert.throws(() => validateRange({ from: "2027-01-01", to: "2027-03-01" }), /31 days/);
  const jql = buildActivityJql({ from: "2027-03-01", to: "2027-03-07" });
  assert.match(jql.resolved, /resolved >= "2027-03-01" AND resolved <= "2027-03-07 23:59"/);
  assert.match(jql.touched, /updatedBy\(currentUser\(\), "2027-03-01", "2027-03-07 23:59"\)/);
});

test("activity separates resolved, moved forward, other updates, my comments and blockers", async () => {
  const { runJiraSearchRequest, jiraRequest } = fakeJira();
  const activity = await collectJiraActivity({ from: "2027-03-01", to: "2027-03-07", accountId: ME, runJiraSearchRequest, jiraRequest });
  assert.deepEqual(activity.resolved.map((i) => i.key), ["ABC-1"]);
  assert.deepEqual(activity.progressed.map((i) => i.key), ["ABC-2"]);
  assert.deepEqual(activity.touched.map((i) => i.key), ["ABC-3"]);
  assert.deepEqual(activity.blockers.map((i) => i.key), ["ABC-4"]);
  assert.deepEqual(activity.commentsByKey["ABC-3"], [{ date: "2027-03-02", text: "Reproduced and sent logs to QA" }]);
  assert.deepEqual(activity.notices, []);
});

test("week markdown groups by goal and adds local records", async () => {
  const { runJiraSearchRequest, jiraRequest } = fakeJira();
  const activity = await collectJiraActivity({ from: "2027-03-01", to: "2027-03-07", accountId: ME, runJiraSearchRequest, jiraRequest });
  const markdown = buildWeekInReviewMarkdown({
    activity,
    goals: [{ id: 1, title: "Lead the migration", links: [{ type: "jira_issue", ref: "ABC-100" }] }],
    todosDone: [{ text: "Book design review", completedAt: "2027-03-02" }],
    trackerEntries: [{ categoryId: 7, entryDate: "2027-03-04", amount: 2, note: "Cloud course" }],
    trackerCategories: [{ id: 7, name: "Training", unit: "hours" }],
    praise: [{ receivedDate: "2027-03-05", typeName: "Praise email", fromName: "Sam", text: "Great cutover" }],
    eodNotes: [{ noteDate: "2027-03-03", text: "**Done today** cutover" }],
  });
  assert.match(markdown, /^## Week in review: 2027-03-01 to 2027-03-07/);
  assert.match(markdown, /### Goal: Lead the migration\n- ABC-1: Ship the cutover \(resolved 2027-03-03\) \(part of ABC-100 Migration\)/);
  assert.match(markdown, /### Moved forward\n- ABC-2: Write the runbook \(now In Review\)/);
  assert.match(markdown, /### Also updated or commented on\n- ABC-3: Help QA \(Open\)\n {2}- Note 2027-03-02: Reproduced and sent logs to QA/);
  assert.match(markdown, /### To-Dos completed\n- Book design review \(2027-03-02\)/);
  assert.match(markdown, /- 2027-03-04: Training 2 hours \(Cloud course\)/);
  assert.match(markdown, /- 2027-03-05, Praise email from Sam: "Great cutover"/);
  assert.match(markdown, /### End-of-day notes/);
  assert.match(markdown, /### Blocked or flagged now\n- ABC-4: Vendor access \(Blocked\)/);
});

test("end of day lists done, next and blockers", async () => {
  const { runJiraSearchRequest, jiraRequest } = fakeJira();
  const activity = await collectJiraActivity({ from: "2027-03-02", to: "2027-03-02", accountId: ME, runJiraSearchRequest, jiraRequest });
  const markdown = buildEndOfDayMarkdown({ activity, todosDone: [{ text: "Send status" }], todosDueNext: [{ text: "Prep demo", dueDate: "2027-03-03" }] });
  assert.match(markdown, /\*\*Done today\*\*\n- ABC-1: Ship the cutover \(resolved\)\n- ABC-2: Write the runbook \(moved to In Review\)\n- Send status\n- ABC-3: Help QA \(update: Reproduced and sent logs to QA\)/);
  assert.match(markdown, /\*\*Next\*\*\n- ABC-2: Write the runbook \(In Review\)\n- ABC-3: Help QA \(Open\)\n- Prep demo \(due 2027-03-03\)/);
  assert.match(markdown, /\*\*Blockers\*\*\n- ABC-4: Vendor access \(Blocked\)/);
});

test("failed searches become notices instead of errors", async () => {
  const activity = await collectJiraActivity({
    from: "2027-03-01", to: "2027-03-01", accountId: ME,
    runJiraSearchRequest: async () => ({ ok: false, data: { errorMessages: ["nope"] } }),
    jiraRequest: async () => ({ ok: true, data: {} }),
  });
  assert.equal(activity.notices.length, 4);
  assert.match(buildEndOfDayMarkdown({ activity }), /Nothing recorded yet/);
});

const withReviewServer = async (run) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "review-route-"));
  const personal = openTodoDatabase(dir);
  const site = new Database(":memory:");
  initDatabase(site);
  const { runJiraSearchRequest, jiraRequest } = fakeJira();
  const prompts = [];
  const app = express();
  app.use(express.json());
  registerReviewRoutes(app, {
    getDb: () => site,
    getPersonalDb: () => personal,
    runJiraSearchRequest: ({ jql }) => runJiraSearchRequest(jql),
    jiraRequest,
    ensureEnvOrRespond: () => true,
    resolveCurrentJiraUser: async () => ({ accountId: ME }),
    completeNarrative: async (input) => { prompts.push(input); return "## Week in review: polished"; },
  });
  const server = await new Promise((resolve) => { const listener = app.listen(0, "127.0.0.1", () => resolve(listener)); });
  const request = (url, options) => fetch(`http://127.0.0.1:${server.address().port}${url}`, options);
  try { await run({ request, personal, site, prompts }); }
  finally { await new Promise((resolve) => server.close(resolve)); personal.close(); site.close(); fs.rmSync(dir, { recursive: true, force: true }); }
};
const json = (method, body) => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

test("review routes build, save, replace and polish", async () => {
  await withReviewServer(async ({ request, personal, site, prompts }) => {
    const training = createCategory(personal, { name: "Certs" });
    createEntry(personal, { categoryId: training.id, entryDate: "2027-03-04", amount: 1.5 });
    createPraise(personal, { receivedDate: "2027-03-05", typeId: listPraiseTypes(personal)[0].id, text: "Nice" });
    createGoal(personal, { title: "Lead the migration", links: [{ type: "jira_issue", ref: "ABC-100" }] });

    const eod = await (await request("/api/review/day?date=2027-03-03")).json();
    assert.match(eod.markdown, /\*\*End of day, 2027-03-03\*\*/);
    assert.equal((await request("/api/review/day/save", json("POST", { date: "2027-03-03", markdown: eod.markdown }))).status, 201);

    const week = await (await request("/api/review/week?start=2027-03-04")).json();
    assert.equal(week.from, "2027-03-01");
    assert.equal(week.saved, null);
    assert.match(week.markdown, /Certs 1\.5 hours/);
    assert.match(week.markdown, /### End-of-day notes\n- 2027-03-03:/);
    assert.match(week.markdown, /### Goal: Lead the migration/);

    assert.equal((await request("/api/review/week/save", json("POST", { from: "2027-03-01", markdown: "v1" }))).status, 201);
    assert.equal((await request("/api/review/week/save", json("POST", { from: "2027-03-03", markdown: "v2" }))).status, 201);
    const rows = site.prepare("SELECT content, report_type FROM generated_reports").all();
    assert.deepEqual(rows, [{ content: "v2", report_type: "week_in_review" }]);
    assert.ok((await (await request("/api/review/week?start=2027-03-01")).json()).saved);
    assert.equal((await request("/api/review/week/save", json("POST", { from: "2027-03-01", markdown: " " }))).status, 400);

    const polished = await (await request("/api/review/polish", json("POST", { kind: "week", markdown: "raw notes" }))).json();
    assert.equal(polished.markdown, "## Week in review: polished");
    assert.equal(prompts[0].context, "raw notes");
    assert.match(prompts[0].systemPrompt, /Use ONLY what is in the notes/);
  });
});
