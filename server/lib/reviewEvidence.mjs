import { adfToPlainText } from "./jiraCommentText.mjs";
import { isIsoDate } from "./personalTracker.mjs";

// The person's own Jira work for a 1:1 Prep or PWB Review window: what they resolved,
// what they moved forward, and other people's issues they updated, with a short
// description and their own comments as the "what I did" evidence.

const MAX_RESOLVED = 100;
const MAX_ACTIVE = 50;
const MAX_CONTRIBUTED = 30;
const MAX_COMMENT_ISSUES = 40;
const COMMENTS_PER_ISSUE = 3;
const COMMENT_CONCURRENCY = 4;
const DESCRIPTION_MAX = 280;
const COMMENT_MAX = 320;
const MAX_RANGE_DAYS = 400;
const DAY_MS = 24 * 60 * 60 * 1000;

const badRequest = (message) => Object.assign(new Error(message), { status: 400 });
const dayValue = (iso) => Date.parse(`${iso}T00:00:00Z`);

const clip = (text, max) => {
  const flat = String(text || "").replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};

const plain = (value) => (value && typeof value === "object" ? adfToPlainText(value) : String(value || ""));

export const buildReviewEvidenceJql = ({ from, to }) => {
  const start = `"${from}"`;
  const end = `"${to} 23:59"`;
  return {
    resolved: `assignee = currentUser() AND resolved >= ${start} AND resolved <= ${end} ORDER BY resolved DESC`,
    active: `assignee = currentUser() AND resolution IS EMPTY AND (status CHANGED DURING (${start}, ${end}) OR issuekey IN updatedBy(currentUser(), ${start}, ${end})) ORDER BY updated DESC`,
    contributed: `(assignee != currentUser() OR assignee IS EMPTY) AND issuekey IN updatedBy(currentUser(), ${start}, ${end}) ORDER BY updated DESC`,
  };
};

const SEARCH_FIELDS = ["summary", "status", "issuetype", "parent", "resolutiondate", "updated", "duedate", "description", "priority", "labels"];

export const mapEvidenceIssue = (issue) => {
  const fields = issue?.fields || {};
  return {
    key: String(issue?.key || ""),
    summary: String(fields.summary || "").trim(),
    status: String(fields.status?.name || "").trim(),
    type: String(fields.issuetype?.name || "").trim(),
    parent: fields.parent?.key ? `${fields.parent.key}${fields.parent.fields?.summary ? ` ${fields.parent.fields.summary}` : ""}` : "",
    resolved: String(fields.resolutiondate || "").slice(0, 10),
    due: String(fields.duedate || "").slice(0, 10),
    priority: String(fields.priority?.name || "").trim(),
    labels: Array.isArray(fields.labels) ? fields.labels.slice(0, 5).map(String) : [],
    description: clip(plain(fields.description), DESCRIPTION_MAX),
  };
};

const runSearch = async (runJiraSearchRequest, jql, maxResults) => {
  try {
    const result = await runJiraSearchRequest(jql, { maxResults, fields: SEARCH_FIELDS });
    if (!result?.ok) {
      const data = result?.data || {};
      return { ok: false, issues: [], error: data.errorMessages?.join(" ") || data.message || "Jira search failed" };
    }
    const issues = Array.isArray(result.data?.issues) ? result.data.issues : [];
    return { ok: true, issues: issues.map(mapEvidenceIssue).filter((issue) => issue.key), truncated: Boolean(result.data?.nextPageToken) };
  } catch (error) {
    return { ok: false, issues: [], error: error instanceof Error ? error.message : String(error) };
  }
};

const mapWithConcurrency = async (items, limit, worker) => {
  let next = 0;
  const run = async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      await worker(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
};

const fetchMyComments = async ({ issueKey, accountId, from, to, jiraRequest }) => {
  const result = await jiraRequest({
    pathWithQuery: `/rest/api/3/issue/${encodeURIComponent(issueKey)}/comment?startAt=0&maxResults=100&orderBy=-created`,
  });
  if (!result?.ok) return { ok: false, comments: [] };
  const comments = (Array.isArray(result.data?.comments) ? result.data.comments : [])
    .filter((comment) => String(comment?.author?.accountId || "") === accountId)
    .map((comment) => ({ date: String(comment.created || "").slice(0, 10), text: clip(plain(comment.body), COMMENT_MAX) }))
    .filter((comment) => comment.date >= from && comment.date <= to && comment.text);
  return { ok: true, comments };
};

/** Jira evidence of the current user's own work between `from` and `to` (YYYY-MM-DD, inclusive). */
export const collectReviewEvidence = async ({ from, to, accountId, runJiraSearchRequest, jiraRequest }) => {
  if (!isIsoDate(from) || !isIsoDate(to)) throw badRequest("Dates must be YYYY-MM-DD.");
  if (from > to) throw badRequest("The start date must be on or before the end date.");
  if (dayValue(to) - dayValue(from) > MAX_RANGE_DAYS * DAY_MS) throw badRequest(`Choose a range of ${MAX_RANGE_DAYS} days or less.`);

  const jql = buildReviewEvidenceJql({ from, to });
  const [resolved, active, contributed] = await Promise.all([
    runSearch(runJiraSearchRequest, jql.resolved, MAX_RESOLVED),
    runSearch(runJiraSearchRequest, jql.active, MAX_ACTIVE),
    runSearch(runJiraSearchRequest, jql.contributed, MAX_CONTRIBUTED),
  ]);
  const notices = [];
  for (const [label, result, max] of [["completed", resolved, MAX_RESOLVED], ["in-progress", active, MAX_ACTIVE], ["contributed-to", contributed, MAX_CONTRIBUTED]]) {
    if (!result.ok) notices.push(`Could not load ${label} issues: ${result.error}`);
    else if (result.truncated) notices.push(`Only the first ${max} ${label} issues are included.`);
  }

  const seen = new Set(resolved.issues.map((issue) => issue.key));
  const activeOnly = active.issues.filter((issue) => !seen.has(issue.key));
  for (const issue of activeOnly) seen.add(issue.key);
  const contributedOnly = contributed.issues.filter((issue) => !seen.has(issue.key));

  const commentsByKey = {};
  if (accountId && typeof jiraRequest === "function") {
    const targets = [...resolved.issues, ...activeOnly, ...contributedOnly].slice(0, MAX_COMMENT_ISSUES);
    let failures = 0;
    await mapWithConcurrency(targets, COMMENT_CONCURRENCY, async (issue) => {
      try {
        const { ok, comments } = await fetchMyComments({ issueKey: issue.key, accountId, from, to, jiraRequest });
        if (!ok) failures += 1;
        if (comments.length) commentsByKey[issue.key] = comments;
      } catch {
        failures += 1;
      }
    });
    if (failures) notices.push(`My comments could not be read for ${failures} issue(s).`);
  }

  return { from, to, resolved: resolved.issues, active: activeOnly, contributed: contributedOnly, commentsByKey, notices };
};

const evidenceLines = (issue, comments = [], extra = "") => {
  const meta = [issue.type, issue.priority ? `${issue.priority} priority` : ""].filter(Boolean).join(", ");
  const lines = [`- ${issue.key}: ${issue.summary}${meta ? ` [${meta}]` : ""}${extra}${issue.parent ? ` - part of ${issue.parent}` : ""}`];
  if (issue.description) lines.push(`  - What it was: ${issue.description}`);
  for (const comment of comments.slice(0, COMMENTS_PER_ISSUE)) lines.push(`  - My note ${comment.date}: ${comment.text}`);
  if (comments.length > COMMENTS_PER_ISSUE) lines.push(`  - …and ${comments.length - COMMENTS_PER_ISSUE} more notes from me`);
  return lines;
};

/** Context section for the AI: the person's own work, the primary evidence for a personal report. */
export const formatReviewEvidence = (evidence) => {
  const { from, to, resolved = [], active = [], contributed = [], commentsByKey = {}, notices = [] } = evidence || {};
  const lines = [
    `## My own Jira work, ${from} to ${to}`,
    "Issues assigned to me or updated by me in this period, with my own comments. This is the primary evidence for what I did.",
  ];
  lines.push("", `### Completed by me (${resolved.length})`);
  if (!resolved.length) lines.push("None in this period.");
  for (const issue of resolved) lines.push(...evidenceLines(issue, commentsByKey[issue.key], issue.resolved ? ` (resolved ${issue.resolved})` : ""));
  lines.push("", `### My work in progress that moved this period (${active.length})`);
  if (!active.length) lines.push("None in this period.");
  for (const issue of active) lines.push(...evidenceLines(issue, commentsByKey[issue.key], ` (now ${issue.status}${issue.due ? `, due ${issue.due}` : ""})`));
  if (contributed.length) {
    lines.push("", `### Other people's issues I contributed to (${contributed.length})`);
    for (const issue of contributed) lines.push(...evidenceLines(issue, commentsByKey[issue.key], ` (${issue.status})`));
  }
  if (notices.length) lines.push("", `_Data notes: ${notices.join(" ")}_`);
  return lines.join("\n");
};

export const MY_WORK_FOCUS_INSTRUCTION = `This report is about one person's own contributions, not the team's. The context has a "My own Jira work" section: make it the backbone of the report.
- Lead with what I personally completed and moved forward, using those issue keys. For each accomplishment say what I did (from the issue and my own notes), the outcome (resolved, shipped, unblocked, decided) and why it mattered, tied to a goal when one fits.
- Group related issues (same epic or parent, same goal) into one accomplishment instead of listing tickets one by one.
- Issues under "Other people's issues I contributed to" are support I gave; describe my part only, never claim the whole issue.
- Query totals, status breakdowns and top-priority lists are background about the wider scope and may include other people's work. Do not present team counts or other people's issues as my accomplishments, and do not open with them.
- If the My own Jira work section is thin, say less rather than padding it with generic statements.`;

export const PRAISE_FOCUS_INSTRUCTION = "The context includes a Praise and feedback received section from my Quick log. Use it as evidence of impact: quote or closely paraphrase the strongest items with who it was from and the date received, and attach each to the accomplishment or goal it supports. Use only praise listed there; never invent or embellish feedback. If none is listed, do not mention praise.";
