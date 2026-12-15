import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildReviewEvidenceJql, collectReviewEvidence, formatReviewEvidence } from "../server/lib/reviewEvidence.mjs";

const issue = (key, extra = {}) => ({
  key,
  fields: {
    summary: `Summary ${key}`,
    status: { name: extra.status || "Done" },
    issuetype: { name: "Story" },
    resolutiondate: extra.resolved || null,
    description: extra.description || null,
    parent: extra.parent ? { key: extra.parent, fields: { summary: "Migration epic" } } : undefined,
  },
});

const fakeJira = ({ resolved = [], active = [], contributed = [], comments = {} } = {}) => {
  const searches = [];
  return {
    searches,
    runJiraSearchRequest: async (jql) => {
      searches.push(jql);
      const issues = jql.includes("resolved >=") ? resolved : jql.startsWith("(assignee !=") ? contributed : active;
      return { ok: true, data: { issues } };
    },
    jiraRequest: async ({ pathWithQuery }) => {
      const key = decodeURIComponent(pathWithQuery.split("/issue/")[1].split("/")[0]);
      return { ok: true, data: { comments: comments[key] || [] } };
    },
  };
};

describe("review evidence", () => {
  it("builds JQL scoped to the current user and the window", () => {
    const jql = buildReviewEvidenceJql({ from: "2026-09-01", to: "2026-11-30" });
    assert.match(jql.resolved, /assignee = currentUser\(\) AND resolved >= "2026-09-01" AND resolved <= "2026-11-30 23:59"/);
    assert.match(jql.active, /updatedBy\(currentUser\(\), "2026-09-01", "2026-11-30 23:59"\)/);
    assert.match(jql.contributed, /^\(assignee != currentUser\(\) OR assignee IS EMPTY\)/);
  });

  it("collects my completed work, in-progress work and my own comments, without duplicates", async () => {
    const jira = fakeJira({
      resolved: [issue("ABC-1", { resolved: "2026-10-02T10:00:00.000+0000", description: "Move the billing job to the new queue", parent: "ABC-100" })],
      active: [issue("ABC-1"), issue("ABC-2", { status: "In Progress" })],
      contributed: [issue("XYZ-9", { status: "In Review" })],
      comments: {
        "ABC-1": [
          { author: { accountId: "me" }, created: "2026-10-01T09:00:00.000+0000", body: "Cut job runtime from 40 to 12 minutes" },
          { author: { accountId: "someone" }, created: "2026-10-01T09:00:00.000+0000", body: "Not mine" },
          { author: { accountId: "me" }, created: "2026-01-01T09:00:00.000+0000", body: "Too old" },
        ],
      },
    });
    const evidence = await collectReviewEvidence({ from: "2026-09-01", to: "2026-11-30", accountId: "me", ...jira });
    assert.deepEqual(evidence.resolved.map((i) => i.key), ["ABC-1"]);
    assert.deepEqual(evidence.active.map((i) => i.key), ["ABC-2"]);
    assert.deepEqual(evidence.contributed.map((i) => i.key), ["XYZ-9"]);
    assert.deepEqual(evidence.commentsByKey["ABC-1"].map((c) => c.text), ["Cut job runtime from 40 to 12 minutes"]);

    const text = formatReviewEvidence(evidence);
    assert.match(text, /^## My own Jira work, 2026-09-01 to 2026-11-30/);
    assert.match(text, /### Completed by me \(1\)\n- ABC-1: Summary ABC-1 \[Story\] \(resolved 2026-10-02\) - part of ABC-100 Migration epic/);
    assert.match(text, /What it was: Move the billing job to the new queue/);
    assert.match(text, /My note 2026-10-01: Cut job runtime from 40 to 12 minutes/);
    assert.match(text, /### Other people's issues I contributed to \(1\)/);
    assert.doesNotMatch(text, /Not mine|Too old/);
  });

  it("allows a yearly window but rejects longer or reversed ranges", async () => {
    const jira = fakeJira();
    await collectReviewEvidence({ from: "2025-12-11", to: "2026-12-11", accountId: "me", ...jira });
    await assert.rejects(collectReviewEvidence({ from: "2024-01-01", to: "2026-12-11", ...jira }), /400 days/);
    await assert.rejects(collectReviewEvidence({ from: "2026-12-11", to: "2026-01-01", ...jira }), /on or before/);
  });

  it("reports a failed search as a data note instead of throwing", async () => {
    const evidence = await collectReviewEvidence({
      from: "2026-11-01", to: "2026-11-30", accountId: "",
      runJiraSearchRequest: async () => ({ ok: false, data: { errorMessages: ["Bad JQL"] } }),
      jiraRequest: async () => ({ ok: true, data: {} }),
    });
    assert.equal(evidence.resolved.length, 0);
    assert.match(formatReviewEvidence(evidence), /Could not load completed issues: Bad JQL/);
  });
});
