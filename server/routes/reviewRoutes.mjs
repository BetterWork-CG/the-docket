import { getRequestOperationContext } from "../lib/jiraRouteContext.mjs";
import { createLogger, errorMessage } from "../lib/logger.mjs";
import { isIsoDate, listCategories, listEntries, localToday } from "../lib/personalTracker.mjs";
import { listPraise } from "../lib/personalPraise.mjs";
import { formatProfileForReport, getProfile, listGoals } from "../lib/personalGoals.mjs";
import { listEodNotes, saveEodNote } from "../lib/eodNotes.mjs";
import {
  addDays,
  buildEndOfDayMarkdown,
  buildWeekInReviewMarkdown,
  collectJiraActivity,
  weekRange,
} from "../lib/workActivity.mjs";
import { buildReviewPolishSystemPrompt, REVIEW_POLISH_KINDS } from "../lib/aiInstructions.mjs";
import { insertGeneratedReport, REPORT_SOURCES } from "../lib/reportArchive.mjs";

// Week in review and End of day. Built only when the user clicks; nothing runs on a schedule.

const log = createLogger("review");
const MARKDOWN_MAX = 20000;
export const WEEK_IN_REVIEW_TYPE = "week_in_review";

const badRequest = (message) => Object.assign(new Error(message), { status: 400 });

const todosBetween = (db, from, to) => db
  .prepare("SELECT text, completed_at FROM todos WHERE done = 1 AND completed_at >= ? AND completed_at <= ? ORDER BY completed_at ASC")
  .all(from, `${to}~`)
  .map((row) => ({ text: row.text, completedAt: String(row.completed_at || "").slice(0, 10) }));

const todosDueBy = (db, date) => db
  .prepare("SELECT text, due_date FROM todos WHERE done = 0 AND due_date != '' AND due_date <= ? ORDER BY due_date ASC LIMIT 10")
  .all(date)
  .map((row) => ({ text: row.text, dueDate: row.due_date }));

const cleanMarkdown = (value) => {
  const text = String(value ?? "").trim();
  if (!text) throw badRequest("There is nothing to save.");
  if (text.length > MARKDOWN_MAX) throw badRequest(`The text must be ${MARKDOWN_MAX} characters or fewer.`);
  return text;
};

export const registerReviewRoutes = (app, context) => {
  const { withSiteOperation = (handler) => handler, getPersonalDb, completeNarrative } = context;

  const handle = (label, handler) => withSiteOperation(async (req, res) => {
    try {
      const result = await handler(req, res);
      if (!res.headersSent) res.json(result);
    } catch (error) {
      if (error?.status) return res.status(error.status).json({ error: error.message });
      log.warn(`${label} failed`, errorMessage(error));
      return res.status(500).json({ error: `${label} failed. ${errorMessage(error)}` });
    }
  });

  const activityFor = async (req, res, range) => {
    const { runJiraSearchRequest, jiraRequest, ensureEnvOrRespond, resolveCurrentJiraUser } = getRequestOperationContext(req, context);
    if (!ensureEnvOrRespond(res)) return null;
    const me = await resolveCurrentJiraUser();
    return collectJiraActivity({
      ...range,
      accountId: String(me?.accountId || ""),
      runJiraSearchRequest: (jql, paging) => runJiraSearchRequest({ jql, ...paging }),
      jiraRequest,
    });
  };

  app.get("/api/review/week", handle("Week in review", async (req, res) => {
    const start = isIsoDate(req.query?.start) ? req.query.start : localToday();
    const range = weekRange(start);
    const activity = await activityFor(req, res, range);
    if (!activity) return undefined;
    const personal = getPersonalDb();
    const markdown = buildWeekInReviewMarkdown({
      activity,
      goals: listGoals(personal),
      todosDone: todosBetween(personal, range.from, range.to),
      trackerEntries: listEntries(personal, range),
      trackerCategories: listCategories(personal, { includeArchived: true }),
      praise: listPraise(personal, range),
      eodNotes: listEodNotes(personal, range),
    });
    const { getDb } = getRequestOperationContext(req, context);
    const saved = getDb().prepare(`SELECT id, created_at FROM generated_reports WHERE report_type = ?
      AND json_extract(meta_json, '$.weekStart') = ? ORDER BY id DESC LIMIT 1`).get(WEEK_IN_REVIEW_TYPE, range.from);
    return { ...range, markdown, notices: activity.notices, saved: saved ? { id: saved.id, createdAt: saved.created_at } : null };
  }));

  app.post("/api/review/week/save", handle("Saving the week in review", (req, res) => {
    const range = weekRange(String(req.body?.from || ""));
    const markdown = cleanMarkdown(req.body?.markdown);
    const { getDb } = getRequestOperationContext(req, context);
    const db = getDb();
    const id = db.transaction(() => {
      db.prepare(`DELETE FROM generated_reports WHERE report_type = ? AND json_extract(meta_json, '$.weekStart') = ?`)
        .run(WEEK_IN_REVIEW_TYPE, range.from);
      return insertGeneratedReport(db, {
        source: REPORT_SOURCES.WORK_WEEK,
        reportType: WEEK_IN_REVIEW_TYPE,
        label: `Week of ${range.from}`,
        content: markdown,
        meta: { weekStart: range.from, weekEnd: range.to, polished: req.body?.polished === true },
      });
    })();
    res.status(201);
    return { id, ...range };
  }));

  app.get("/api/review/day", handle("End of day", async (req, res) => {
    const date = isIsoDate(req.query?.date) ? req.query.date : localToday();
    const activity = await activityFor(req, res, { from: date, to: date });
    if (!activity) return undefined;
    const personal = getPersonalDb();
    return {
      date,
      markdown: buildEndOfDayMarkdown({
        activity,
        todosDone: todosBetween(personal, date, date),
        todosDueNext: todosDueBy(personal, addDays(date, 1)),
      }),
      notices: activity.notices,
    };
  }));

  app.post("/api/review/day/save", handle("Saving the end-of-day note", (req, res) => {
    const saved = saveEodNote(getPersonalDb(), { date: req.body?.date, text: cleanMarkdown(req.body?.markdown) });
    res.status(201);
    return saved;
  }));

  app.post("/api/review/polish", handle("Polish with AI", async (req) => {
    const kind = req.body?.kind === REVIEW_POLISH_KINDS.DAY ? REVIEW_POLISH_KINDS.DAY : REVIEW_POLISH_KINDS.WEEK;
    const markdown = cleanMarkdown(req.body?.markdown);
    const profile = formatProfileForReport(getProfile(getPersonalDb()));
    const polished = await completeNarrative({
      systemPrompt: buildReviewPolishSystemPrompt({ kind, profile }),
      context: markdown,
      label: kind === REVIEW_POLISH_KINDS.DAY ? "end of day" : "week in review",
      aiPath: req.body?.aiPath,
    });
    return { markdown: String(polished || "").trim() };
  }));
};
