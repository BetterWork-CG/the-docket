import { listCategories, listEntries } from "./personalTracker.mjs";
import { listPraise } from "./personalPraise.mjs";
import { listGoals } from "./personalGoals.mjs";
import { listEodNotes } from "./eodNotes.mjs";
import { buildWeekInReviewMarkdown, collectJiraActivity } from "./workActivity.mjs";
import { formatMeetingsForDay, formatMeetingsForWeek, listEvents } from "./personalCalendar.mjs";

// Shared by the Week in review dialog (reviewRoutes) and The Docket MCP server (mcpRoutes).

export const todosBetween = (db, from, to) => db
  .prepare("SELECT text, completed_at FROM todos WHERE done = 1 AND completed_at >= ? AND completed_at <= ? ORDER BY completed_at ASC")
  .all(from, `${to}~`)
  .map((row) => ({ text: row.text, completedAt: String(row.completed_at || "").slice(0, 10) }));

export const todosDueBy = (db, date) => db
  .prepare("SELECT text, due_date FROM todos WHERE done = 0 AND due_date != '' AND due_date <= ? ORDER BY due_date ASC LIMIT 10")
  .all(date)
  .map((row) => ({ text: row.text, dueDate: row.due_date }));

export const collectActivityForRange = async (operation, range) => {
  const me = await operation.resolveCurrentJiraUser();
  return collectJiraActivity({
    ...range,
    accountId: String(me?.accountId || ""),
    runJiraSearchRequest: (jql, paging) => operation.runJiraSearchRequest({ jql, ...paging }),
    jiraRequest: operation.jiraRequest,
  });
};

export const buildWeekMarkdownFor = (personal, range, activity) => buildWeekInReviewMarkdown({
  activity,
  goals: listGoals(personal),
  todosDone: todosBetween(personal, range.from, range.to),
  trackerEntries: listEntries(personal, range),
  trackerCategories: listCategories(personal, { includeArchived: true }),
  praise: listPraise(personal, range),
  eodNotes: listEodNotes(personal, range),
  meetingLines: formatMeetingsForWeek(listEvents(personal, range)),
});

export const meetingsLineFor = (personal, date) => formatMeetingsForDay(listEvents(personal, { from: date, to: date }));
