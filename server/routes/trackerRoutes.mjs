import { createLogger } from "../lib/logger.mjs";
import {
  createCategory,
  createEntry,
  deleteEntry,
  deleteOrArchiveCategory,
  getTrackerSummary,
  isIsoDate,
  listCategories,
  listEntries,
  updateCategory,
  updateEntry,
} from "../lib/personalTracker.mjs";
import { buildTrackerWorkbook } from "../lib/trackerWorkbook.mjs";
import {
  createGoal,
  deleteGoal,
  getProfile,
  listGoals,
  saveProfile,
  updateGoal,
} from "../lib/personalGoals.mjs";
import {
  createPraise,
  createPraiseType,
  deleteOrArchivePraiseType,
  deletePraise,
  listPraise,
  listPraiseTypes,
  updatePraise,
  updatePraiseType,
} from "../lib/personalPraise.mjs";

const log = createLogger("tracker");
const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const badRequest = (message) => Object.assign(new Error(message), { status: 400 });

const parseId = (value) => {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw badRequest("Invalid id.");
  return id;
};

const parseCategoryIds = (value) => {
  if (value === undefined || value === null || value === "") return [];
  const list = Array.isArray(value) ? value : String(value).split(",");
  return list.map((item) => parseId(item));
};

const parseOptionalId = (value) => (value === undefined || value === null || value === "" ? null : parseId(value));

const parseRange = ({ from = "", to = "" } = {}) => {
  if (from && !isIsoDate(from)) throw badRequest("from must be YYYY-MM-DD.");
  if (to && !isIsoDate(to)) throw badRequest("to must be YYYY-MM-DD.");
  if (from && to && from > to) throw badRequest("The start date must be on or before the end date.");
  return { from, to };
};

// Personal tracker routes read the site-independent personal database, so they are
// deliberately not wrapped in the Jira site-operation guard.
export const registerTrackerRoutes = (app, { getDb }) => {
  const handle = (label, handler) => async (req, res) => {
    try {
      const result = await handler(req, res);
      if (!res.headersSent) res.json(result);
    } catch (error) {
      if (error?.status) return res.status(error.status).json({ error: error.message });
      log.error(`${label} failed`, error?.message);
      return res.status(500).json({ error: "The tracker request failed. Try again." });
    }
  };

  app.get("/api/tracker/categories", handle("GET categories", (req) => ({
    items: listCategories(getDb(), { includeArchived: req.query?.includeArchived === "1" }),
  })));

  app.post("/api/tracker/categories", handle("POST category", (req, res) => {
    res.status(201);
    return createCategory(getDb(), req.body);
  }));

  app.put("/api/tracker/categories/:id", handle("PUT category", (req) =>
    updateCategory(getDb(), parseId(req.params.id), req.body || {})));

  app.delete("/api/tracker/categories/:id", handle("DELETE category", (req) => ({
    result: deleteOrArchiveCategory(getDb(), parseId(req.params.id)),
  })));

  app.get("/api/tracker/entries", handle("GET entries", (req) => {
    const { from, to } = parseRange(req.query);
    return { items: listEntries(getDb(), { from, to, categoryIds: parseCategoryIds(req.query?.categoryId) }) };
  }));

  app.post("/api/tracker/entries", handle("POST entry", (req, res) => {
    res.status(201);
    return createEntry(getDb(), req.body);
  }));

  app.put("/api/tracker/entries/:id", handle("PUT entry", (req) =>
    updateEntry(getDb(), parseId(req.params.id), req.body || {})));

  app.delete("/api/tracker/entries/:id", handle("DELETE entry", (req) => {
    deleteEntry(getDb(), parseId(req.params.id));
    return { ok: true };
  }));

  app.get("/api/tracker/summary", handle("GET summary", (req) => {
    const today = isIsoDate(req.query?.today) ? req.query.today : undefined;
    return { items: getTrackerSummary(getDb(), { today, includeArchived: req.query?.includeArchived === "1" }) };
  }));

  app.post("/api/tracker/export", handle("POST export", async (req, res) => {
    const { from, to } = parseRange(req.body || {});
    if (!from || !to) throw badRequest("Choose a start and end date.");
    const categoryIds = parseCategoryIds(req.body?.categoryIds);
    const db = getDb();
    const today = isIsoDate(req.body?.today) ? req.body.today : undefined;
    const summary = getTrackerSummary(db, { today, includeArchived: true })
      .filter((row) => !categoryIds.length || categoryIds.includes(row.category.id));
    const entries = listEntries(db, { from, to, categoryIds: summary.map((row) => row.category.id) });
    const praise = req.body?.includePraise === false ? null : listPraise(db, { from, to });
    const buffer = await buildTrackerWorkbook({ from, to, summary, entries, praise });
    res.setHeader("Content-Type", XLSX_TYPE);
    res.setHeader("Content-Disposition", `attachment; filename="my-tracker-${from}-to-${to}.xlsx"`);
    res.setHeader("Cache-Control", "no-store");
    res.send(Buffer.from(buffer));
  }));

  // Goals (with success criteria) and the About me profile share the personal database.
  app.get("/api/tracker/goals", handle("GET goals", (req) => ({
    items: listGoals(getDb(), { includeArchived: req.query?.includeArchived === "1" }),
  })));

  app.post("/api/tracker/goals", handle("POST goal", (req, res) => {
    res.status(201);
    return createGoal(getDb(), req.body);
  }));

  app.put("/api/tracker/goals/:id", handle("PUT goal", (req) =>
    updateGoal(getDb(), parseId(req.params.id), req.body || {})));

  app.delete("/api/tracker/goals/:id", handle("DELETE goal", (req) => {
    deleteGoal(getDb(), parseId(req.params.id));
    return { ok: true };
  }));

  app.get("/api/tracker/profile", handle("GET profile", () => getProfile(getDb())));

  app.put("/api/tracker/profile", handle("PUT profile", (req) => saveProfile(getDb(), req.body || {})));

  // Praise and feedback received.
  app.get("/api/tracker/praise-types", handle("GET praise types", (req) => ({
    items: listPraiseTypes(getDb(), { includeArchived: req.query?.includeArchived === "1" }),
  })));

  app.post("/api/tracker/praise-types", handle("POST praise type", (req, res) => {
    res.status(201);
    return createPraiseType(getDb(), req.body || {});
  }));

  app.put("/api/tracker/praise-types/:id", handle("PUT praise type", (req) =>
    updatePraiseType(getDb(), parseId(req.params.id), req.body || {})));

  app.delete("/api/tracker/praise-types/:id", handle("DELETE praise type", (req) => ({
    result: deleteOrArchivePraiseType(getDb(), parseId(req.params.id)),
  })));

  app.get("/api/tracker/praise", handle("GET praise", (req) => {
    const { from, to } = parseRange(req.query);
    return {
      items: listPraise(getDb(), {
        from,
        to,
        typeId: parseOptionalId(req.query?.typeId),
        goalId: parseOptionalId(req.query?.goalId),
      }),
    };
  }));

  app.post("/api/tracker/praise", handle("POST praise", (req, res) => {
    res.status(201);
    return createPraise(getDb(), req.body);
  }));

  app.put("/api/tracker/praise/:id", handle("PUT praise", (req) =>
    updatePraise(getDb(), parseId(req.params.id), req.body || {})));

  app.delete("/api/tracker/praise/:id", handle("DELETE praise", (req) => {
    deletePraise(getDb(), parseId(req.params.id));
    return { ok: true };
  }));
};
