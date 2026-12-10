import test from "node:test";
import assert from "node:assert/strict";
import {
  adfMentionsAccount,
  buildMentionsJql,
  collectMentions,
  normalizeMentionLookbackDays,
} from "../server/lib/jiraMentions.mjs";

const ME = "acct-me";
const OTHER = "acct-other";
const NOW = Date.parse("2026-12-10T12:00:00Z");
const mention = (id, text = "@Someone") => ({ type: "mention", attrs: { id, text } });
const doc = (...inline) => ({ type: "doc", version: 1, content: [{ type: "paragraph", content: inline }] });
const text = (value) => ({ type: "text", text: value });

test("adfMentionsAccount finds nested mention nodes for the account only", () => {
  assert.equal(adfMentionsAccount(doc(text("hi "), mention(ME)), ME), true);
  assert.equal(adfMentionsAccount(doc(text("hi "), mention(OTHER)), ME), false);
  assert.equal(adfMentionsAccount(doc(text("acct-me in plain text")), ME), false);
  assert.equal(adfMentionsAccount(null, ME), false);
  assert.equal(adfMentionsAccount(doc(mention(ME)), ""), false);
});

test("lookback days fall back to 14 and the JQL skips Done work", () => {
  assert.equal(normalizeMentionLookbackDays("30"), 30);
  assert.equal(normalizeMentionLookbackDays(5), 14);
  assert.match(buildMentionsJql(7), /updated >= -7d/);
  assert.match(buildMentionsJql(7), /statusCategory != Done/);
});

test("collectMentions keeps recent comments by others that tag the user", async () => {
  const issues = [
    { key: "ABC-1", fields: { summary: "One", status: { name: "In Progress" }, updated: "2026-12-09T10:00:00Z",
      reporter: { accountId: OTHER, displayName: "Pat" }, description: doc(text("cc "), mention(ME)) } },
    { key: "ABC-2", fields: { summary: "Two", status: { name: "To Do" }, updated: "2026-12-09T10:00:00Z",
      reporter: { accountId: ME }, description: doc(mention(ME)) } },
  ];
  const comments = {
    "ABC-1": [
      { id: "10", created: "2026-12-08T09:00:00Z", author: { accountId: OTHER, displayName: "Pat" }, body: doc(mention(ME), text(" please review")) },
      { id: "11", created: "2026-11-01T09:00:00Z", author: { accountId: OTHER, displayName: "Pat" }, body: doc(mention(ME)) },
    ],
    "ABC-2": [
      { id: "20", created: "2026-12-09T09:00:00Z", author: { accountId: ME, displayName: "Me" }, body: doc(mention(ME)) },
      { id: "21", created: "2026-12-09T11:00:00Z", author: { accountId: OTHER, displayName: "Sam" }, body: doc(text("no tag")) },
    ],
  };
  let searchedJql = "";
  const result = await collectMentions({
    accountId: ME,
    days: 14,
    now: NOW,
    runJiraSearchRequest: async (jql) => { searchedJql = jql; return { ok: true, data: { issues, isLast: true } }; },
    jiraRequest: async ({ pathWithQuery }) => {
      const key = decodeURIComponent(pathWithQuery.split("/issue/")[1].split("/")[0]);
      return { ok: true, data: { comments: comments[key] || [] } };
    },
  });

  assert.match(searchedJql, /currentUser\(\)/);
  assert.deepEqual(result.items.map((item) => item.id.replace(/:[a-f0-9]{16}$/, ":hash")),
    ["ABC-1:description:hash", "ABC-1:comment:10"]);
  const comment = result.items.find((item) => item.source === "comment");
  assert.equal(comment.author, "Pat");
  assert.equal(comment.snippet, "@Someone please review");
  assert.equal(result.truncated, false);
  assert.equal(result.failedIssues, 0);
});

test("collectMentions reports a failed Jira search", async () => {
  await assert.rejects(
    collectMentions({ accountId: ME, runJiraSearchRequest: async () => ({ ok: false, data: { errorMessages: ["bad jql"] } }), jiraRequest: async () => ({}) }),
    /bad jql/,
  );
});
