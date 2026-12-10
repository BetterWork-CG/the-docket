import { getEffectiveDueDateForIssue } from "../utils/jiraIssueDoneDates.js";

// JQL has no months unit (`m` is minutes); `-3M` matched nothing.
export const monthsAgoDateString = (months) => {
  const d = new Date();
  d.setMonth(d.getMonth() - Number(months || 0));
  return d.toISOString().slice(0, 10);
};

const isIssueOpen = (issue) => {
  const status = String(issue?.fields?.status?.name || issue?.status || "").toLowerCase();
  return !/(closed|resolved|done)/.test(status);
};

export const isIssueOverdueByEffectiveDueDate = (issue, dueDateContext, isOpen) => {
  if (!isOpen(issue)) {
    return false;
  }
  const effectiveDue = getEffectiveDueDateForIssue(issue, dueDateContext);
  if (!effectiveDue) {
    return false;
  }
  const today = new Date().toISOString().slice(0, 10);
  return effectiveDue < today;
};

export const COMPLETED_LIMIT = 40;

const completedDate = (issue) => String(issue?.fields?.resolutiondate || issue?.resolutiondate || issue?.fields?.updated || "").slice(0, 10);

// Closed issues, newest first, so career reports can name what was actually delivered.
export const buildCompletedList = (issues, isOpen = isIssueOpen, limit = COMPLETED_LIMIT) => issues
  .filter((issue) => !isOpen(issue))
  .map((issue) => ({
    key: issue.key,
    summary: issue.fields?.summary || issue.summary || "",
    type: issue.fields?.issuetype?.name || "",
    resolved: completedDate(issue),
    parent: issue.fields?.parent ? `${issue.fields.parent.key}${issue.fields.parent.fields?.summary ? ` ${issue.fields.parent.fields.summary}` : ""}` : "",
  }))
  .sort((a, b) => b.resolved.localeCompare(a.resolved) || String(a.key).localeCompare(String(b.key)))
  .slice(0, limit);

export const buildSummaryFromIssues = (issues, jiraRowPriorities, dueDateContext, isOpen = isIssueOpen) => {
  const open = issues.filter(isOpen);
  return {
    completed: buildCompletedList(issues, isOpen),
    total: issues.length,
    open: open.length,
    closed: issues.length - open.length,
    overdue: open.filter((iss) => isIssueOverdueByEffectiveDueDate(iss, dueDateContext, isOpen)).length,
    topPriorities: open
      .sort((a, b) => (jiraRowPriorities[a.key] || 99) - (jiraRowPriorities[b.key] || 99))
      .slice(0, 8)
      .map((iss) => ({
        key: iss.key,
        summary: iss.fields?.summary || iss.summary || "",
        status: iss.fields?.status?.name || iss.status || "",
        assignee: iss.fields?.assignee?.displayName || iss.assignee || "Unassigned",
        isOverdue: isIssueOverdueByEffectiveDueDate(iss, dueDateContext, isOpen),
      })),
  };
};
