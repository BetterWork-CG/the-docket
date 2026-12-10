// @-mention call-out: find recent Jira comments and descriptions that tag the current user.
// Jira's text search (`comment ~ currentUser()`) finds candidate issues but cannot filter by
// comment date, so each candidate's comments are read and checked for a real ADF mention node.

import { createHash } from "node:crypto";
import { adfToPlainText } from "./jiraCommentText.mjs";

export const MENTION_LOOKBACK_OPTIONS = [7, 14, 30, 90];
export const DEFAULT_MENTION_LOOKBACK_DAYS = 14;
const MAX_CANDIDATE_ISSUES = 100;
const MAX_COMMENTS_PER_ISSUE = 100;
const COMMENT_FETCH_CONCURRENCY = 5;
const SNIPPET_LENGTH = 220;
const DAY_MS = 24 * 60 * 60 * 1000;

export const normalizeMentionLookbackDays = (value) => {
  const days = Number(value);
  return MENTION_LOOKBACK_OPTIONS.includes(days) ? days : DEFAULT_MENTION_LOOKBACK_DAYS;
};

export const buildMentionsJql = (days) =>
  `(comment ~ currentUser() OR description ~ currentUser()) AND updated >= -${normalizeMentionLookbackDays(days)}d ` +
  "AND statusCategory != Done ORDER BY updated DESC";

/** True when an ADF document contains a mention node for this account. */
export const adfMentionsAccount = (node, accountId) => {
  const id = String(accountId || "").trim();
  if (!id || !node || typeof node !== "object") return false;
  if (Array.isArray(node)) return node.some((child) => adfMentionsAccount(child, id));
  if (node.type === "mention" && String(node.attrs?.id || "").trim() === id) return true;
  return Array.isArray(node.content) && node.content.some((child) => adfMentionsAccount(child, id));
};

export const mentionSnippet = (body) => {
  const text = adfToPlainText(body).replace(/\s+/g, " ").trim();
  return text.length > SNIPPET_LENGTH ? `${text.slice(0, SNIPPET_LENGTH - 1).trimEnd()}…` : text;
};

const toTime = (value) => {
  const time = Date.parse(String(value || ""));
  return Number.isFinite(time) ? time : NaN;
};

const descriptionMentionId = (issueKey, description) =>
  `${issueKey}:description:${createHash("sha256").update(JSON.stringify(description ?? null)).digest("hex").slice(0, 16)}`;

const mapWithConcurrency = async (items, limit, worker) => {
  const results = new Array(items.length);
  let next = 0;
  const run = async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await worker(items[index], index);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
};

const fetchIssueComments = async ({ issueKey, jiraRequest }) => {
  const result = await jiraRequest({
    pathWithQuery: `/rest/api/3/issue/${encodeURIComponent(issueKey)}/comment?startAt=0&maxResults=${MAX_COMMENTS_PER_ISSUE}&orderBy=-created`,
  });
  if (!result?.ok) return { ok: false, comments: [] };
  return { ok: true, comments: Array.isArray(result.data?.comments) ? result.data.comments : [] };
};

/**
 * Collect mentions of `accountId` made by other people within the lookback window.
 * `runJiraSearchRequest(jql, paging)` returns `{ ok, data }` like the shared route context.
 */
export const collectMentions = async ({ accountId, days, runJiraSearchRequest, jiraRequest, now = Date.now() }) => {
  const me = String(accountId || "").trim();
  if (!me) throw new Error("Could not identify your Jira account.");
  const lookbackDays = normalizeMentionLookbackDays(days);
  const cutoff = now - lookbackDays * DAY_MS;

  const search = await runJiraSearchRequest(buildMentionsJql(lookbackDays), {
    maxResults: MAX_CANDIDATE_ISSUES,
    fields: ["summary", "status", "description", "updated", "reporter"],
  });
  if (!search?.ok) {
    const data = search?.data || {};
    throw new Error(data.errorMessages?.join(" ") || data.message || data.error || "Jira search for mentions failed");
  }
  const issues = Array.isArray(search.data?.issues) ? search.data.issues : [];
  const truncated = Boolean(search.data?.nextPageToken) && search.data?.isLast !== true;

  let failedIssues = 0;
  const perIssue = await mapWithConcurrency(issues, COMMENT_FETCH_CONCURRENCY, async (issue) => {
    const issueKey = String(issue?.key || "").trim();
    if (!issueKey) return [];
    const fields = issue.fields || {};
    const base = {
      issueKey,
      summary: String(fields.summary || "").trim(),
      status: String(fields.status?.name || "").trim(),
    };
    const found = [];

    const updatedAt = toTime(fields.updated);
    const reporterId = String(fields.reporter?.accountId || "").trim();
    if (adfMentionsAccount(fields.description, me) && updatedAt >= cutoff && reporterId !== me) {
      found.push({
        ...base,
        id: descriptionMentionId(issueKey, fields.description),
        source: "description",
        author: String(fields.reporter?.displayName || "").trim(),
        createdAt: String(fields.updated || ""),
        snippet: mentionSnippet(fields.description),
      });
    }

    const { ok, comments } = await fetchIssueComments({ issueKey, jiraRequest });
    if (!ok) failedIssues += 1;
    for (const comment of comments) {
      const createdAt = toTime(comment?.created);
      const authorId = String(comment?.author?.accountId || "").trim();
      if (!(createdAt >= cutoff) || authorId === me || !adfMentionsAccount(comment?.body, me)) continue;
      found.push({
        ...base,
        id: `${issueKey}:comment:${comment.id}`,
        source: "comment",
        commentId: String(comment.id || ""),
        author: String(comment?.author?.displayName || "").trim(),
        createdAt: String(comment.created || ""),
        snippet: mentionSnippet(comment.body),
      });
    }
    return found;
  });

  const items = perIssue.flat().sort((a, b) => toTime(b.createdAt) - toTime(a.createdAt));
  return { days: lookbackDays, items, truncated, failedIssues, candidateIssues: issues.length };
};
