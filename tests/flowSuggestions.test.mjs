import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computeFlowSuggestions, evaluateIssue, findSignal } from "../shared/flowSuggestions.mjs";
import { blockerLinksFrom, attachSuggestionSignals, descriptionSnippet } from "../server/lib/flowReport.mjs";
import { buildFlowReportMarkdown, computeFlowReport, flowTitleFor } from "../shared/flowMetrics.mjs";

const nowDay = "2026-12-10";
const at = (day) => `${day}T10:00:00.000+0000`;
const comment = (day, text, author = "Sam Doe") => ({ author, created: at(day), text });
const issue = (over = {}) => ({
  key: "ODI-1", summary: "Thing", status: "In Progress", statusCategory: "indeterminate", priority: "Medium",
  created: at("2026-10-01"), dueDate: null, transitions: [{ at: at("2026-11-01"), from: "To Do", to: "In Progress" }],
  comments: [], links: [], flagged: false, ...over,
});
const row = (over = {}) => ({ key: "ODI-1", status: "In Progress", idle: 5, age: 70, ...over });
const kinds = (list) => list.map((s) => s.kind).sort();

describe("findSignal", () => {
  it("matches phrases and ignores negated ones", () => {
    const DONE = /(^|[^a-z])(merged|is done)(?=$|[^a-z])/g;
    assert.equal(findSignal("PR merged this morning", DONE), "merged");
    assert.equal(findSignal("This is not merged yet", DONE), null);
    assert.equal(findSignal("Hasn't been merged", DONE), null);
    assert.equal(findSignal("emerged", DONE), null);
  });
});

describe("evaluateIssue", () => {
  it("suggests Done when the latest comment says the work is finished", () => {
    const out = evaluateIssue(issue({ comments: [comment("2026-12-08", "Fix is deployed to prod, all good.")] }), row(), { nowDay });
    assert.deepEqual(kinds(out), ["status"]);
    assert.match(out[0].action, /Done/);
    assert.equal(out[0].evidence[0].author, "Sam Doe");
    assert.equal(out[0].evidence[0].ago, 2);
  });

  it("ignores a 'done' comment written before the current status", () => {
    const out = evaluateIssue(issue({ comments: [comment("2026-10-15", "Design is done")] }), row(), { nowDay });
    assert.equal(out.filter((s) => s.kind === "status").length, 0);
  });

  it("does not call work finished when the comment is negated", () => {
    const out = evaluateIssue(issue({ comments: [comment("2026-12-08", "Not fixed yet, still digging")] }), row(), { nowDay });
    assert.equal(out.length, 0);
  });

  it("suggests review when the comment says a PR is up", () => {
    const out = evaluateIssue(issue({ comments: [comment("2026-12-09", "PR is up, please review")] }), row(), { nowDay });
    assert.match(out[0].action, /review/);
  });

  it("suggests In Progress when a To Do issue has a 'started' comment", () => {
    const out = evaluateIssue(issue({ status: "To Do", statusCategory: "new", transitions: [], comments: [comment("2026-12-09", "Picking this up today")] }), row({ status: "To Do" }), { nowDay });
    assert.match(out[0].action, /In Progress/);
  });

  it("asks for a blocker when comments talk of waiting and nothing is recorded", () => {
    const out = evaluateIssue(issue({ comments: [comment("2026-12-05", "Waiting on the platform team for credentials")] }), row(), { nowDay });
    assert.deepEqual(kinds(out), ["blocker"]);
  });

  it("does not ask for a blocker when the issue is flagged or has an open blocker link", () => {
    const waiting = [comment("2026-12-05", "Waiting on the platform team")];
    assert.equal(evaluateIssue(issue({ comments: waiting, flagged: true }), row(), { nowDay }).filter((s) => s.kind === "blocker").length, 0);
    const links = [{ relation: "blockedBy", key: "PLAT-9", status: "In Progress", done: false }];
    assert.equal(evaluateIssue(issue({ comments: waiting, links }), row(), { nowDay }).filter((s) => s.kind === "blocker").length, 0);
  });

  it("says the blocker cleared when every blocking issue is closed and the issue is still flagged", () => {
    const links = [{ relation: "blockedBy", key: "PLAT-9", status: "Done", done: true }];
    const out = evaluateIssue(issue({ links, flagged: true }), row({ idle: 40 }), { nowDay });
    assert.deepEqual(kinds(out), ["unblock"], "a stale flag is cleared, not escalated");
    assert.deepEqual(out[0].links, ["PLAT-9"]);
  });

  it("asks what a Blocked-status issue is waiting on when nothing is recorded", () => {
    const out = evaluateIssue(issue({ status: "Blocked" }), row({ status: "Blocked" }), { nowDay });
    assert.deepEqual(kinds(out), ["blocker"]);
  });

  it("escalates overdue work and work blocked for weeks", () => {
    const overdue = evaluateIssue(issue({ dueDate: "2026-11-20" }), row(), { nowDay });
    assert.deepEqual(kinds(overdue), ["escalate"]);
    assert.match(overdue[0].reason, /20 days past its due date/);
    const links = [{ relation: "blockedBy", key: "PLAT-9", status: "To Do", done: false }];
    const blocked = evaluateIssue(issue({ links }), row({ idle: 21 }), { nowDay });
    assert.deepEqual(kinds(blocked), ["escalate"]);
    assert.deepEqual(blocked[0].links, ["PLAT-9"]);
  });

  it("does not escalate overdue work whose latest comment says it is done", () => {
    const out = evaluateIssue(issue({ dueDate: "2026-11-01", comments: [comment("2026-12-09", "Released, closing this")] }), row(), { nowDay });
    assert.deepEqual(kinds(out), ["status"]);
  });

  it("flags quiet stalled In Progress work, but not when comments show recent activity", () => {
    const quiet = evaluateIssue(issue({ comments: [] }), row({ idle: 45 }), { nowDay });
    assert.deepEqual(kinds(quiet), ["status"]);
    assert.match(quiet[0].reason, /no comments/);
    const chatty = evaluateIssue(issue({ comments: [comment("2026-12-07", "Still investigating the root cause")] }), row({ idle: 45 }), { nowDay });
    assert.equal(chatty.length, 0);
    const unread = evaluateIssue(issue({ comments: null }), row({ idle: 45 }), { nowDay });
    assert.equal(unread.length, 0, "unknown comments must not read as silence");
  });
});

describe("computeFlowSuggestions", () => {
  it("sorts high severity first and counts by kind", () => {
    const a = issue({ key: "A-1", comments: [comment("2026-12-01", "Waiting for legal approval")] });
    const b = issue({ key: "B-1", dueDate: "2026-10-01" });
    const result = computeFlowSuggestions([row({ key: "A-1" }), row({ key: "B-1" })], new Map([["A-1", a], ["B-1", b]]), { now: nowDay });
    assert.equal(result.total, 2);
    assert.equal(result.items[0].key, "B-1");
    assert.equal(result.counts.blocker, 1);
    assert.equal(result.counts.escalate, 1);
  });
});

describe("blockerLinksFrom", () => {
  it("keeps only blocking links, with direction and closed state", () => {
    const links = blockerLinksFrom([
      { type: { inward: "is blocked by", outward: "blocks" }, inwardIssue: { key: "X-1", fields: { status: { name: "Done", statusCategory: { key: "done" } } } } },
      { type: { inward: "is blocked by", outward: "blocks" }, outwardIssue: { key: "X-2", fields: { status: { name: "To Do", statusCategory: { key: "new" } } } } },
      { type: { inward: "relates to", outward: "relates to" }, outwardIssue: { key: "X-3", fields: {} } },
    ]);
    assert.deepEqual(links, [
      { relation: "blockedBy", key: "X-1", summary: "", status: "Done", done: true },
      { relation: "blocks", key: "X-2", summary: "", status: "To Do", done: false },
    ]);
  });
});

describe("attachSuggestionSignals", () => {
  it("reads comments and the Flagged field for open issues only", async () => {
    const calls = [];
    const jiraRequest = async ({ method, pathWithQuery, body }) => {
      calls.push(pathWithQuery);
      if (method === "POST") return { ok: true, data: { issues: [{ key: "ODI-2" }] } };
      return { ok: true, data: { comments: [{ author: { displayName: "Ann" }, created: at("2026-12-01"), body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Waiting on infra" }] }] } }] } };
    };
    const issues = [
      { key: "ODI-1", status: "Done", statusCategory: "done" },
      { key: "ODI-2", status: "In Progress", statusCategory: "indeterminate" },
      { key: "ODI-3", status: "To Do", statusCategory: "new" },
    ];
    const meta = await attachSuggestionSignals({ issues, jiraRequest, now: new Date("2026-12-10") });
    assert.deepEqual(meta, { openCount: 2, commentsRead: 2, flagKnown: true });
    assert.equal(issues[0].comments, undefined);
    assert.equal(issues[1].flagged, true);
    assert.equal(issues[2].flagged, false);
    assert.equal(issues[1].comments[0].text, "Waiting on infra");
    assert.ok(!calls.some((p) => p.includes("ODI-1/comment")));
  });

  it("leaves flagged unknown when the site has no Flagged field", async () => {
    const jiraRequest = async ({ method }) => (method === "POST" ? { ok: false, status: 400, data: {} } : { ok: true, data: { comments: [] } });
    const issues = [{ key: "ODI-2", status: "In Progress", statusCategory: "indeterminate" }];
    const meta = await attachSuggestionSignals({ issues, jiraRequest });
    assert.equal(meta.flagKnown, false);
    assert.equal(issues[0].flagged, null);
  });
});

describe("computeFlowReport suggestions", () => {
  const base = { summary: "S", type: "Task", priority: "Medium", created: at("2026-11-01"), updated: at("2026-12-01"), resolved: null, dueDate: null, transitions: [] };
  it("adds a suggestions block and markdown section when signals are present", () => {
    const issues = [{ ...base, key: "ODI-1", status: "In Progress", statusCategory: "indeterminate", comments: [comment("2026-12-09", "Merged and deployed")], links: [], flagged: false }];
    const data = computeFlowReport(issues, { now: nowDay, windowStart: "2026-01-01", windowEnd: nowDay });
    assert.equal(data.suggestions.total, 1);
    assert.match(buildFlowReportMarkdown(data), /## Suggested actions[\s\S]*Consider moving to Done/);
  });
  it("omits suggestions for reports built without signals", () => {
    const issues = [{ ...base, key: "ODI-1", status: "In Progress", statusCategory: "indeterminate" }];
    const data = computeFlowReport(issues, { now: nowDay, windowStart: "2026-01-01", windowEnd: nowDay });
    assert.equal(data.suggestions, undefined);
  });
});

describe("titles and task summaries", () => {
  it("descriptionSnippet keeps the first paragraph, trimmed", () => {
    const adf = { type: "doc", content: [
      { type: "paragraph", content: [{ type: "text", text: "Build the nightly export so finance gets a CSV each morning." }] },
      { type: "paragraph", content: [{ type: "text", text: "Second paragraph ignored." }] },
    ] };
    assert.equal(descriptionSnippet(adf), "Build the nightly export so finance gets a CSV each morning.");
    assert.ok(descriptionSnippet("word ".repeat(100)).length <= 240);
    assert.equal(descriptionSnippet(null), "");
  });

  it("suggestions carry the issue title and description snippet", () => {
    const out = evaluateIssue(issue({ summary: "Safari export", about: "Fix the export button.", comments: [comment("2026-12-08", "Merged")] }), row(), { nowDay });
    assert.equal(out[0].title, "Safari export");
    assert.equal(out[0].about, "Fix the export button.");
  });

  it("the report knows titles for issues, parents and blocking issues, and markdown shows them", () => {
    const base = { type: "Task", priority: "Medium", created: at("2026-11-01"), updated: at("2026-12-01"), resolved: null, dueDate: null, transitions: [], comments: [], flagged: true };
    const issues = [{ ...base, key: "ODI-1", summary: "Export fix", status: "Blocked", statusCategory: "indeterminate", parent: "ODI-9", parentSummary: "Reporting epic",
      links: [{ relation: "blockedBy", key: "PLAT-9", summary: "Grant service account", status: "Done", done: true }] }];
    const data = computeFlowReport(issues, { now: nowDay, windowStart: "2026-01-01", windowEnd: nowDay, baseUrl: "https://x.test/browse/" });
    assert.equal(flowTitleFor(data, "ODI-9"), "Reporting epic");
    assert.equal(flowTitleFor(data, "PLAT-9"), "Grant service account");
    const md = buildFlowReportMarkdown(data);
    assert.match(md, /\[ODI-9\]\(https:\/\/x\.test\/browse\/ODI-9\) \(Reporting epic\)/);
    assert.match(md, /\[PLAT-9\]\([^)]+\) \(Grant service account\)/);
  });
});

describe("review and backlog cases from real reports", () => {
  const rfv = { status: "Ready for Verification", transitions: [{ at: at("2026-12-01"), from: "In Progress", to: "Ready for Verification" }] };
  it("does not suggest Done for a merged issue already in verification", () => {
    const out = evaluateIssue(issue({ ...rfv, comments: [comment("2026-12-08", "Merged to dev and tested. Need review of the email responses before pushing to prod. [image]")] }), row({ status: rfv.status }), { nowDay });
    assert.equal(out.filter((s) => s.kind === "status").length, 0);
    const plain = evaluateIssue(issue({ ...rfv, comments: [comment("2026-12-08", "This has been merged to the dev branch [image]")] }), row({ status: rfv.status }), { nowDay });
    assert.equal(plain.filter((s) => s.kind === "status").length, 0);
  });
  it("does suggest Done in verification once the comment says it is live or verified", () => {
    const out = evaluateIssue(issue({ ...rfv, comments: [comment("2026-12-08", "Verified in prod, all good")] }), row({ status: rfv.status }), { nowDay });
    assert.match(out[0].action, /Done/);
  });
  it("strips [image] placeholders from quoted comments", () => {
    const out = evaluateIssue(issue({ comments: [comment("2026-12-08", "Deployed to prod [image] [image]")] }), row(), { nowDay });
    assert.equal(out[0].evidence[0].snippet, "Deployed to prod");
  });
  it("an on-hold backlog item gets a low-priority blocker nudge, not an escalation", () => {
    const out = evaluateIssue(issue({ status: "Backlog", statusCategory: "new", transitions: [], comments: [comment("2026-10-09", "On hold - the team may switch tools.")] }), row({ status: "Backlog", idle: 62 }), { nowDay });
    assert.deepEqual(kinds(out), ["blocker"]);
    assert.equal(out[0].severity, "low");
  });
});
