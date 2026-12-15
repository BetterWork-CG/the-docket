import { adfToPlainText } from "./jiraCommentText.mjs";
import { isIsoDate } from "./personalTracker.mjs";

// Week in review and End of day: what the current user did in Jira over a date range,
// plus their local To-Dos, tracker entries and praise. Built on click only.

const MAX_ISSUES = 60;
const MAX_COMMENT_ISSUES = 30;
const COMMENT_CONCURRENCY = 4;
const SNIPPET_MAX = 200;
const DAY_MS = 24 * 60 * 60 * 1000;

const badRequest = (message) => Object.assign(new Error(message), { status: 400 });

const isoDay = (date) => date.toISOString().slice(0, 10);
const parseIso = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};
export const addDays = (iso, days) => isoDay(new Date(parseIso(iso).getTime() + days * DAY_MS));

/** Monday..Sunday week containing `iso`. */
export const weekRange = (iso) => {
  if (!isIsoDate(iso)) throw badRequest("Week start must be YYYY-MM-DD.");
  const day = parseIso(iso).getUTCDay();
  const from = addDays(iso, -((day + 6) % 7));
  return { from, to: addDays(from, 6) };
};

export const validateRange = ({ from, to }) => {
  if (!isIsoDate(from) || !isIsoDate(to)) throw badRequest("Dates must be YYYY-MM-DD.");
  if (from > to) throw badRequest("The start date must be on or before the end date.");
  if (parseIso(to) - parseIso(from) > 31 * DAY_MS) throw badRequest("Choose a range of 31 days or less.");
  return { from, to };
};

const jqlDate = (iso) => `"${iso}"`;
const jqlEnd = (iso) => `"${iso} 23:59"`;

export const buildActivityJql = ({ from, to }) => ({
  resolved: `assignee = currentUser() AND resolved >= ${jqlDate(from)} AND resolved <= ${jqlEnd(to)} ORDER BY resolved DESC`,
  progressed: `assignee = currentUser() AND resolution IS EMPTY AND status CHANGED DURING (${jqlDate(from)}, ${jqlEnd(to)}) ORDER BY updated DESC`,
  touched: `issuekey IN updatedBy(currentUser(), ${jqlDate(from)}, ${jqlEnd(to)}) ORDER BY updated DESC`,
  open: "assignee = currentUser() AND resolution IS EMPTY ORDER BY updated DESC",
});

const SEARCH_FIELDS = ["summary", "status", "issuetype", "parent", "resolutiondate", "updated", "duedate", "flagged"];

const mapIssue = (issue) => {
  const fields = issue?.fields || {};
  return {
    key: String(issue?.key || ""),
    summary: String(fields.summary || "").trim(),
    status: String(fields.status?.name || "").trim(),
    statusCategory: String(fields.status?.statusCategory?.key || ""),
    type: String(fields.issuetype?.name || "").trim(),
    parent: fields.parent?.key ? `${fields.parent.key}${fields.parent.fields?.summary ? ` ${fields.parent.fields.summary}` : ""}` : "",
    resolved: String(fields.resolutiondate || "").slice(0, 10),
    updated: String(fields.updated || "").slice(0, 10),
    due: String(fields.duedate || "").slice(0, 10),
    flagged: Array.isArray(fields.flagged) ? fields.flagged.length > 0 : Boolean(fields.flagged),
  };
};

const runSearch = async (runJiraSearchRequest, jql) => {
  const result = await runJiraSearchRequest(jql, { maxResults: MAX_ISSUES, fields: SEARCH_FIELDS });
  if (!result?.ok) {
    const data = result?.data || {};
    return { ok: false, issues: [], error: data.errorMessages?.join(" ") || data.message || "Jira search failed" };
  }
  const issues = Array.isArray(result.data?.issues) ? result.data.issues : [];
  return { ok: true, issues: issues.map(mapIssue).filter((issue) => issue.key), truncated: Boolean(result.data?.nextPageToken) };
};

const mapWithConcurrency = async (items, limit, worker) => {
  const results = new Array(items.length);
  let next = 0;
  const run = async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await worker(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
};

const snippet = (text) => {
  const flat = String(text || "").replace(/\s+/g, " ").trim();
  return flat.length > SNIPPET_MAX ? `${flat.slice(0, SNIPPET_MAX - 1)}…` : flat;
};

const fetchMyComments = async ({ issueKey, accountId, from, to, jiraRequest }) => {
  const result = await jiraRequest({
    pathWithQuery: `/rest/api/3/issue/${encodeURIComponent(issueKey)}/comment?startAt=0&maxResults=50&orderBy=-created`,
  });
  if (!result?.ok) return { ok: false, comments: [] };
  const comments = (Array.isArray(result.data?.comments) ? result.data.comments : [])
    .filter((comment) => String(comment?.author?.accountId || "") === accountId)
    .map((comment) => ({ date: String(comment.created || "").slice(0, 10), text: snippet(adfToPlainText(comment.body)) }))
    .filter((comment) => comment.date >= from && comment.date <= to && comment.text);
  return { ok: true, comments };
};

/**
 * Jira activity for the current user between `from` and `to` (inclusive, YYYY-MM-DD).
 * `runJiraSearchRequest(jql, paging)` and `jiraRequest(opts)` come from the route context.
 */
export const collectJiraActivity = async ({ from, to, accountId, runJiraSearchRequest, jiraRequest }) => {
  validateRange({ from, to });
  const jql = buildActivityJql({ from, to });
  const notices = [];
  const [resolved, progressed, touched, open] = await Promise.all([
    runSearch(runJiraSearchRequest, jql.resolved),
    runSearch(runJiraSearchRequest, jql.progressed),
    runSearch(runJiraSearchRequest, jql.touched),
    runSearch(runJiraSearchRequest, jql.open),
  ]);
  for (const [label, result] of [["resolved", resolved], ["moved forward", progressed], ["updated", touched], ["open", open]]) {
    if (!result.ok) notices.push(`Could not load ${label} issues: ${result.error}`);
    else if (result.truncated) notices.push(`Only the first ${MAX_ISSUES} ${label} issues are included.`);
  }

  const resolvedKeys = new Set(resolved.issues.map((issue) => issue.key));
  const progressedOnly = progressed.issues.filter((issue) => !resolvedKeys.has(issue.key));
  const shownKeys = new Set([...resolvedKeys, ...progressedOnly.map((issue) => issue.key)]);
  const otherTouched = touched.issues.filter((issue) => !shownKeys.has(issue.key));

  const commentTargets = [...resolved.issues, ...progressedOnly, ...otherTouched]
    .filter((issue) => touched.issues.some((item) => item.key === issue.key))
    .slice(0, MAX_COMMENT_ISSUES);
  const commentsByKey = {};
  let commentFailures = 0;
  if (accountId && jiraRequest) {
    await mapWithConcurrency(commentTargets, COMMENT_CONCURRENCY, async (issue) => {
      const { ok, comments } = await fetchMyComments({ issueKey: issue.key, accountId, from, to, jiraRequest });
      if (!ok) commentFailures += 1;
      if (comments.length) commentsByKey[issue.key] = comments;
    });
  }
  if (commentFailures) notices.push(`Comments could not be read for ${commentFailures} issue(s).`);

  const blockers = open.issues.filter((issue) => issue.flagged || /block/i.test(issue.status));
  return {
    from,
    to,
    resolved: resolved.issues,
    progressed: progressedOnly,
    touched: otherTouched,
    open: open.issues,
    blockers,
    commentsByKey,
    notices,
  };
};

// ── Markdown ─────────────────────────────────────────────────────────────────

const issueLine = (issue, { comments = [], extra = "" } = {}) => {
  const parent = issue.parent ? ` (part of ${issue.parent})` : "";
  const lines = [`- ${issue.key}: ${issue.summary}${extra}${parent}`];
  for (const comment of comments.slice(0, 3)) lines.push(`  - Note ${comment.date}: ${comment.text}`);
  if (comments.length > 3) lines.push(`  - …and ${comments.length - 3} more notes`);
  return lines;
};

const goalForIssue = (goals, issue) => goals.find((goal) => (goal.links || []).some((link) => link.type === "jira_issue"
  && (link.ref === issue.key || (issue.parent && issue.parent.startsWith(`${link.ref} `)) || issue.parent === link.ref)));

const formatAmount = (value) => String(Math.round((Number(value) || 0) * 100) / 100);

const localSections = ({ todosDone = [], trackerEntries = [], trackerCategories = [], praise = [] }) => {
  const lines = [];
  if (todosDone.length) {
    lines.push("", "### To-Dos completed");
    for (const todo of todosDone) lines.push(`- ${todo.text}${todo.completedAt ? ` (${todo.completedAt})` : ""}`);
  }
  if (trackerEntries.length) {
    const names = new Map(trackerCategories.map((category) => [category.id, category]));
    lines.push("", "### Tracked time");
    for (const entry of trackerEntries) {
      const category = names.get(entry.categoryId);
      lines.push(`- ${entry.entryDate}: ${category?.name || "Tracked item"} ${formatAmount(entry.amount)} ${category?.unit || ""}${entry.note ? ` (${entry.note})` : ""}`.replace(/\s+\(/, " ("));
    }
  }
  if (praise.length) {
    lines.push("", "### Praise and feedback received");
    for (const item of praise) {
      lines.push(`- ${item.receivedDate}, ${item.typeName}${item.fromName ? ` from ${item.fromName}` : ""}: "${item.text.replace(/\s+/g, " ")}"`);
    }
  }
  return lines;
};

/** Plain Markdown week in review. No AI. */
export const buildWeekInReviewMarkdown = ({ activity, goals = [], eodNotes = [], meetingLines = [], ...local }) => {
  const { from, to, resolved = [], progressed = [], touched = [], blockers = [], commentsByKey = {}, notices = [] } = activity;
  const lines = [`## Week in review: ${from} to ${to}`];
  const byGoal = new Map();
  const ungrouped = { resolved: [], progressed: [] };
  for (const [bucket, list] of [["resolved", resolved], ["progressed", progressed]]) {
    for (const issue of list) {
      const goal = goalForIssue(goals, issue);
      if (goal) {
        if (!byGoal.has(goal.id)) byGoal.set(goal.id, { goal, resolved: [], progressed: [] });
        byGoal.get(goal.id)[bucket].push(issue);
      } else {
        ungrouped[bucket].push(issue);
      }
    }
  }
  for (const { goal, resolved: done, progressed: moving } of byGoal.values()) {
    lines.push("", `### Goal: ${goal.title}`);
    for (const issue of done) lines.push(...issueLine(issue, { comments: commentsByKey[issue.key], extra: ` (resolved ${issue.resolved})` }));
    for (const issue of moving) lines.push(...issueLine(issue, { comments: commentsByKey[issue.key], extra: ` (now ${issue.status})` }));
  }
  if (ungrouped.resolved.length) {
    lines.push("", "### Completed");
    for (const issue of ungrouped.resolved) lines.push(...issueLine(issue, { comments: commentsByKey[issue.key], extra: issue.resolved ? ` (resolved ${issue.resolved})` : "" }));
  }
  if (ungrouped.progressed.length) {
    lines.push("", "### Moved forward");
    for (const issue of ungrouped.progressed) lines.push(...issueLine(issue, { comments: commentsByKey[issue.key], extra: ` (now ${issue.status})` }));
  }
  if (touched.length) {
    lines.push("", "### Also updated or commented on");
    for (const issue of touched) lines.push(...issueLine(issue, { comments: commentsByKey[issue.key], extra: ` (${issue.status})` }));
  }
  if (!resolved.length && !progressed.length && !touched.length) {
    lines.push("", "No Jira activity found for this week.");
  }
  lines.push(...localSections(local));
  lines.push(...meetingLines);
  if (eodNotes.length) {
    lines.push("", "### End-of-day notes");
    for (const note of eodNotes) lines.push(`- ${note.noteDate}: ${note.text.replace(/\s+/g, " ").slice(0, 400)}`);
  }
  if (blockers.length) {
    lines.push("", "### Blocked or flagged now");
    for (const issue of blockers) lines.push(`- ${issue.key}: ${issue.summary} (${issue.status}${issue.flagged ? ", flagged" : ""})`);
  }
  if (notices.length) {
    lines.push("", "_Notes: " + notices.join(" ") + "_");
  }
  return lines.join("\n");
};

/** Plain Markdown end-of-day draft for one date. No AI. */
export const buildEndOfDayMarkdown = ({ activity, todosDone = [], todosDueNext = [], meetingsLine = "" }) => {
  const { from: date, resolved = [], progressed = [], touched = [], open = [], blockers = [], commentsByKey = {}, notices = [] } = activity;
  const lines = [`**End of day, ${date}**`, "", "**Done today**"];
  const done = [
    ...resolved.map((issue) => `- ${issue.key}: ${issue.summary} (resolved)`),
    ...progressed.map((issue) => `- ${issue.key}: ${issue.summary} (moved to ${issue.status})`),
    ...todosDone.map((todo) => `- ${todo.text}`),
  ];
  for (const issue of touched) {
    const notes = commentsByKey[issue.key] || [];
    if (notes.length) done.push(`- ${issue.key}: ${issue.summary} (update: ${notes[0].text})`);
  }
  lines.push(...(done.length ? done : ["- Nothing recorded yet"]));
  if (meetingsLine) lines.push("", meetingsLine);

  const resolvedKeys = new Set(resolved.map((issue) => issue.key));
  const touchedOpen = [...progressed, ...touched].filter((issue) => !resolvedKeys.has(issue.key) && issue.statusCategory !== "done");
  const next = [
    ...touchedOpen.map((issue) => `- ${issue.key}: ${issue.summary} (${issue.status})`),
    ...todosDueNext.map((todo) => `- ${todo.text}${todo.dueDate ? ` (due ${todo.dueDate})` : ""}`),
  ];
  if (!next.length) {
    for (const issue of open.slice(0, 3)) next.push(`- ${issue.key}: ${issue.summary} (${issue.status})`);
  }
  lines.push("", "**Next**", ...(next.length ? [...new Set(next)] : ["- Nothing planned yet"]));
  lines.push("", "**Blockers**", ...(blockers.length
    ? blockers.map((issue) => `- ${issue.key}: ${issue.summary} (${issue.status}${issue.flagged ? ", flagged" : ""})`)
    : ["- None"]));
  if (notices.length) lines.push("", `_${notices.join(" ")}_`);
  return lines.join("\n");
};
