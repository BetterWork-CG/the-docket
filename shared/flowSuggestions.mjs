// Flow report suggestions: advisory nudges for open issues (change status, escalate, add or
// clear a blocker). Pure functions, no I/O. Nothing here changes Jira; the report only shows
// what the person may want to do and the evidence behind it.
//
// Evidence comes from three places on each normalized issue:
//   - comments:  [{ author, created, text }] newest first (recent comments only)
//   - links:     [{ relation: "blockedBy" | "blocks", key, status, done }]
//   - flagged:   true when Jira's Flagged (impediment) field is set, null when unknown
// plus status, due date, idle days and the status-change history from the flow report.
// Own date helpers (calendar days, as in flowMetrics.mjs) so the two modules don't import each other.
const dayStr = (value) => {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  const s = String(value ?? "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
};
const dayNum = (s) => {
  const [y, m, d] = s.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86400000;
};
const daysBetween = (a, b) => dayNum(b) - dayNum(a);

export const SUGGESTION_KINDS = {
  status: "Change status",
  escalate: "Escalate",
  blocker: "Add a blocker",
  unblock: "Clear a blocker",
};

const SEVERITY_RANK = { high: 0, medium: 1, low: 2 };

// Phrases are matched on lower-cased text. Negations right before a phrase cancel it
// ("not done yet", "isn't fixed"), so a hedged comment never reads as finished work.
const DONE_PHRASES = [
  "is done", "are done", "it's done", "its done", "all done", "now done", "work is done", "done and",
  "completed", "complete now", "is complete", "fixed", "has been fixed", "merged", "deployed",
  "released", "shipped", "resolved", "live in prod", "in production now", "closing this", "can be closed", "ok to close",
];
// Once an issue is already in review / verification, "merged" or "fixed" is what put it there.
// Only phrases that mean it is live or accepted suggest closing it.
const FINAL_PHRASES = [
  "deployed to prod", "deployed to production", "pushed to prod", "pushed to production", "released", "shipped",
  "live in prod", "in production now", "verified", "verification passed", "passed qa", "qa passed", "closing this",
  "can be closed", "ok to close", "accepted", "signed off",
];
const REVIEW_PHRASES = [
  "ready for review", "ready for qa", "ready for testing", "ready to test", "please review", "pr is up",
  "pr up", "pull request is up", "opened a pr", "opened pr", "raised a pr", "up for review", "awaiting review", "in review",
];
const STARTED_PHRASES = [
  "started on", "starting on", "started work", "working on this", "working on it", "picking this up",
  "picked this up", "picking it up", "i'm on it", "im on it", "began work", "kicked off",
];
const WAITING_PHRASES = [
  "waiting on", "waiting for", "blocked by", "blocked on", "is blocked", "are blocked", "we're blocked", "still blocked",
  "depends on", "dependent on", "dependency on", "pending approval", "pending from", "pending on", "need input from",
  "needs input from", "need access", "needs access", "waiting to hear", "on hold", "can't proceed", "cannot proceed",
  "can't continue", "cannot continue", "held up by", "stuck on",
];
const UNBLOCKED_PHRASES = [
  "unblocked", "no longer blocked", "not blocked anymore", "blocker resolved", "blocker is resolved",
  "dependency resolved", "dependency is done", "got access", "access granted", "approved",
];

const NEGATION = /\b(not|n't|never|no|yet to|isn't|aren't|wasn't|hasn't|haven't|won't|can't|cannot)\s+(\w+\s+){0,2}$/;

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const phraseRegex = (phrases) => new RegExp(`(^|[^a-z])(${phrases.map(escapeRegex).join("|")})(?=$|[^a-z])`, "g");
const DONE_RE = phraseRegex(DONE_PHRASES);
const FINAL_RE = phraseRegex(FINAL_PHRASES);
// Work that still names a next step is not finished ("need review before pushing to prod").
const PENDING_RE = /\b(need|needs|needed|waiting|pending|before|still|todo|to do|next step|remaining)\b/;
const REVIEW_RE = phraseRegex(REVIEW_PHRASES);
const STARTED_RE = phraseRegex(STARTED_PHRASES);
const WAITING_RE = phraseRegex(WAITING_PHRASES);
const UNBLOCKED_RE = phraseRegex(UNBLOCKED_PHRASES);

/** First non-negated phrase match in the text, or null. Returns the matched phrase. */
export const findSignal = (text, re) => {
  const lower = String(text || "").toLowerCase();
  re.lastIndex = 0;
  let match;
  while ((match = re.exec(lower))) {
    const start = match.index + match[1].length;
    const before = lower.slice(Math.max(0, start - 30), start);
    if (!NEGATION.test(before)) return match[2];
  }
  return null;
};

const SNIPPET_LENGTH = 160;
const snippetOf = (text) => {
  const flat = String(text || "").replace(/\[(image|media|attachment)\]/gi, " ").replace(/\s+/g, " ").trim();
  return flat.length > SNIPPET_LENGTH ? `${flat.slice(0, SNIPPET_LENGTH - 1)}…` : flat;
};

const evidenceFor = (comment, nowDay) => {
  const day = dayStr(comment.created);
  return {
    source: "comment",
    author: String(comment.author || "").trim() || "Someone",
    day: day || "",
    ago: day ? Math.max(0, daysBetween(day, nowDay)) : null,
    snippet: snippetOf(comment.text),
  };
};

const isInProgress = (status) => /in progress|in development|doing|implement/i.test(status);
const isReview = (status) => /review|verif|qa|test/i.test(status);
const isBlockedStatus = (status) => /blocked|on hold|waiting|impeded/i.test(status);
const isNotStarted = (statusCategory, status) =>
  !isReview(status) && (statusCategory === "new" || /backlog|to do|todo|open|ready for dev|ready to start|selected|new/i.test(status));
const isHighPriority = (priority) => /highest|high|critical|blocker|urgent|p0|p1/i.test(String(priority || ""));

const lastStatusChangeDay = (issue) => {
  const transitions = Array.isArray(issue?.transitions) ? issue.transitions : null;
  if (!transitions) return null;
  const days = transitions.map((t) => dayStr(t.at)).filter(Boolean).sort();
  return days.length ? days[days.length - 1] : dayStr(issue.created);
};

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * Evaluate one open issue. Returns an array of suggestions (often empty).
 * `row` is the flow report's open-table row ({ key, status, idle, age }).
 */
export const evaluateIssue = (issue, row, { nowDay, stalledDays = 30 } = {}) => {
  const out = [];
  const status = String(issue?.status || row?.status || "");
  const statusCategory = String(issue?.statusCategory || "");
  const idle = Number.isFinite(row?.idle) ? row.idle : 0;
  const dueDay = dayStr(issue?.dueDate);
  const overdueBy = dueDay && dueDay < nowDay ? daysBetween(dueDay, nowDay) : 0;
  const statusSince = lastStatusChangeDay(issue);
  const notStarted = isNotStarted(statusCategory, status);

  const comments = Array.isArray(issue?.comments) ? issue.comments : null;
  const links = Array.isArray(issue?.links) ? issue.links : [];
  const blockers = links.filter((l) => l.relation === "blockedBy");
  const openBlockers = blockers.filter((l) => !l.done);
  const doneBlockers = blockers.filter((l) => l.done);
  const flagged = issue?.flagged === true;
  const hasBlockerRecorded = openBlockers.length > 0 || flagged;

  // Comments written since the issue entered its current status carry the newest truth.
  const sinceStatus = (comments || []).filter((c) => {
    const day = dayStr(c.created);
    return day && (!statusSince || day >= statusSince);
  });
  const latest = (comments || [])[0] || null;
  const latestDay = latest ? dayStr(latest.created) : null;
  const daysSinceComment = latestDay ? daysBetween(latestDay, nowDay) : null;

  const firstWith = (list, re) => {
    for (const c of list) {
      const phrase = findSignal(c.text, re);
      if (phrase) return { comment: c, phrase };
    }
    return null;
  };
  const evidence = (hit) => (hit ? [evidenceFor(hit.comment, nowDay)] : []);
  const push = (s) => out.push({
    key: row?.key || issue?.key || "",
    title: String(issue?.summary || row?.summary || ""),
    about: String(issue?.about || ""),
    status,
    ...s,
  });

  // Only the newest relevant comment counts: a later "still blocked" outranks an older "done".
  const inReview = isReview(status);
  const doneCandidate = firstWith(sinceStatus.slice(0, 1), inReview ? FINAL_RE : DONE_RE);
  const doneHit = doneCandidate && !PENDING_RE.test(String(doneCandidate.comment.text || "").toLowerCase()) ? doneCandidate : null;
  const reviewHit = doneHit ? null : firstWith(sinceStatus.slice(0, 1), REVIEW_RE);
  const waitingHit = firstWith(sinceStatus.slice(0, 2), WAITING_RE);
  const unblockedHit = firstWith(sinceStatus.slice(0, 2), UNBLOCKED_RE);
  const startedHit = firstWith(sinceStatus.slice(0, 2), STARTED_RE);

  // ── 1. Status looks behind the conversation
  if (doneHit && !waitingHit) {
    push({
      kind: "status",
      severity: "high",
      action: "Consider moving to Done",
      reason: `The latest comment says the work is finished ("${doneHit.phrase}"), but the issue is still ${status}.`,
      evidence: evidence(doneHit),
    });
  } else if (reviewHit && !isReview(status) && !waitingHit) {
    push({
      kind: "status",
      severity: "medium",
      action: "Consider moving to review",
      reason: `The latest comment says it is ready for review ("${reviewHit.phrase}"), but the issue is still ${status}.`,
      evidence: evidence(reviewHit),
    });
  } else if (startedHit && isNotStarted(statusCategory, status) && !isBlockedStatus(status)) {
    push({
      kind: "status",
      severity: "medium",
      action: "Consider moving to In Progress",
      reason: `A recent comment says work has started ("${startedHit.phrase}"), but the issue is still ${status}.`,
      evidence: evidence(startedHit),
    });
  }

  // ── 2. Blockers: talk of waiting with nothing recorded, or a recorded blocker that has cleared
  if (waitingHit && !hasBlockerRecorded) {
    push({
      kind: "blocker",
      severity: notStarted ? "low" : overdueBy > 0 || idle >= 14 ? "high" : "medium",
      action: "Add a blocker",
      reason: `A recent comment says the work is waiting ("${waitingHit.phrase}"), but no blocker is recorded. Flag the issue or link the blocking issue with "is blocked by" so the wait is visible.`,
      evidence: evidence(waitingHit),
    });
  } else if (isBlockedStatus(status) && !hasBlockerRecorded && !doneBlockers.length) {
    push({
      kind: "blocker",
      severity: "medium",
      action: "Record what it is blocked by",
      reason: `The status is ${status}, but there is no flag or "is blocked by" link saying what it is waiting on.`,
      evidence: [],
    });
  }

  if (doneBlockers.length && !openBlockers.length && (flagged || isBlockedStatus(status))) {
    const keys = doneBlockers.map((l) => l.key).slice(0, 3);
    const steps = [flagged ? "remove the flag" : "", isBlockedStatus(status) ? `move it out of ${status}` : ""].filter(Boolean).join(" and ");
    push({
      kind: "unblock",
      severity: "high",
      action: "Blocker cleared",
      reason: `Every issue it was blocked by is now closed. Consider whether to ${steps}. Closed blockers:`,
      evidence: [],
      links: keys,
    });
  } else if ((flagged || isBlockedStatus(status)) && unblockedHit && !waitingHit) {
    push({
      kind: "unblock",
      severity: "medium",
      action: flagged ? "Remove the flag" : "Move it out of blocked",
      reason: `A recent comment says the blocker has cleared ("${unblockedHit.phrase}"), but the issue is still ${flagged ? "flagged" : status}.`,
      evidence: evidence(unblockedHit),
    });
  }

  // ── 3. Escalation: overdue, long blocked, or important work going quiet
  // A flag or Blocked status whose blocking issues are all closed is stale: suggest clearing it, not escalating.
  const blockerCleared = out.some((s) => s.kind === "unblock");
  const blockedFor = (hasBlockerRecorded || isBlockedStatus(status)) && !blockerCleared ? idle : 0;
  const escalate = [];
  if (overdueBy >= 7) escalate.push(`it is ${plural(overdueBy, "day")} past its due date (${dueDay})`);
  else if (overdueBy > 0 && (hasBlockerRecorded || waitingHit)) escalate.push(`it is past its due date (${dueDay}) and still waiting on a blocker`);
  if (blockedFor >= 14) escalate.push(`it has been blocked with no status change for ${plural(blockedFor, "day")}`);
  else if (waitingHit && !hasBlockerRecorded && !notStarted && daysSinceComment !== null && daysSinceComment >= 14) {
    escalate.push(`it has been waiting on someone else for ${plural(daysSinceComment, "day")} since the last comment`);
  }
  if (isHighPriority(issue?.priority) && idle >= stalledDays && (daysSinceComment === null || daysSinceComment >= 14)) {
    escalate.push(`it is ${issue.priority} priority with no status change in ${plural(idle, "day")}`);
  }
  if (escalate.length && !doneHit) {
    const owners = openBlockers.map((l) => l.key).slice(0, 3);
    push({
      kind: "escalate",
      severity: overdueBy >= 14 || blockedFor >= 30 || escalate.length > 1 ? "high" : "medium",
      action: "Consider escalating",
      reason: `Raise it with your lead${owners.length ? " or the owners of the blocking issues" : ""}: ${escalate.join("; ")}.${owners.length ? " Blocking issues:" : ""}`,
      evidence: waitingHit ? evidence(waitingHit) : latest && daysSinceComment !== null ? [evidenceFor(latest, nowDay)] : [],
      links: owners,
    });
  }

  // ── 4. Stalled with no conversation: the status is probably out of date
  const quiet = comments !== null && (daysSinceComment === null || daysSinceComment >= stalledDays);
  if (!out.some((s) => s.kind === "status") && isInProgress(status) && idle >= stalledDays && quiet && !hasBlockerRecorded) {
    push({
      kind: "status",
      severity: "low",
      action: "Update or move back",
      reason: `It has been ${status} for ${plural(idle, "day")} with ${daysSinceComment === null ? "no comments" : `no comment in ${plural(daysSinceComment, "day")}`}. If work paused, move it back to To Do; if it is waiting, add a blocker; if it is finished, close it.`,
      evidence: [],
    });
  }

  return out;
};

/**
 * Suggestions for every open row in a computed flow report.
 * `issuesByKey` maps the report row key to the normalized issue (with comments, links, flagged).
 */
export const computeFlowSuggestions = (openRows, issuesByKey, { now, stalledDays = 30, maxItems = 40 } = {}) => {
  const nowDay = dayStr(now) || dayStr(new Date());
  const all = [];
  for (const row of Array.isArray(openRows) ? openRows : []) {
    const issue = issuesByKey.get(row.key);
    if (!issue) continue;
    all.push(...evaluateIssue(issue, row, { nowDay, stalledDays }));
  }
  all.sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || a.key.localeCompare(b.key));
  const counts = Object.fromEntries(Object.keys(SUGGESTION_KINDS).map((k) => [k, all.filter((s) => s.kind === k).length]));
  return { items: all.slice(0, maxItems), total: all.length, counts };
};

export const SUGGESTIONS_DISCLAIMER =
  "Suggestions only. Nothing changes in Jira until you make the change yourself. Comment evidence is matched by phrase, so read the comment before acting.";

