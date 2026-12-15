import express from "express";
import { createLogger, errorMessage } from "../lib/logger.mjs";
import {
  addUrlSource,
  deleteSource,
  importCalendarFile,
  listEvents,
  listSources,
  logEventToTracker,
  refreshUrlSource,
} from "../lib/personalCalendar.mjs";

// Calendar import (personal database, no Jira site). The .ics file is sent as the raw
// request body (Content-Type text/calendar) so large exports are not limited by the
// JSON body size.

const log = createLogger("calendar");

const parseId = (value) => {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw Object.assign(new Error("Invalid id."), { status: 400 });
  return id;
};

export const registerCalendarRoutes = (app, { getDb, fetchImpl } = {}) => {
  const handle = (label, handler) => async (req, res) => {
    try {
      const result = await handler(req, res);
      if (!res.headersSent) res.json(result);
    } catch (error) {
      if (error?.status) return res.status(error.status).json({ error: error.message });
      if (error?.type === "entity.too.large") return res.status(413).json({ error: "That calendar file is larger than 10 MB." });
      log.warn(`${label} failed`, errorMessage(error));
      return res.status(500).json({ error: `${label} failed. ${errorMessage(error)}` });
    }
  };
  const icsBody = express.text({ type: ["text/calendar", "text/plain", "application/octet-stream"], limit: "10mb" });

  app.get("/api/tracker/calendar/sources", handle("Loading calendars", () => ({ items: listSources(getDb()) })));

  app.post("/api/tracker/calendar/import", (req, res, next) => icsBody(req, res, (error) => {
    if (error) return res.status(error.type === "entity.too.large" ? 413 : 400).json({ error: error.type === "entity.too.large" ? "That calendar file is larger than 10 MB." : "Could not read that file." });
    return next();
  }), handle("Importing the calendar", (req, res) => {
    const result = importCalendarFile(getDb(), {
      sourceId: req.query?.sourceId ? parseId(req.query.sourceId) : null,
      name: req.query?.name,
      text: typeof req.body === "string" ? req.body : "",
    });
    res.status(201);
    return result;
  }));

  app.post("/api/tracker/calendar/sources", handle("Adding the calendar link", async (req, res) => {
    const result = await addUrlSource(getDb(), { name: req.body?.name, url: req.body?.url }, { fetchImpl });
    res.status(201);
    return result;
  }));

  app.post("/api/tracker/calendar/sources/:id/refresh", handle("Refreshing the calendar", (req) =>
    refreshUrlSource(getDb(), parseId(req.params.id), { fetchImpl })));

  app.delete("/api/tracker/calendar/sources/:id", handle("Removing the calendar", (req) => deleteSource(getDb(), parseId(req.params.id))));

  app.get("/api/tracker/calendar/events", handle("Loading meetings", (req) => ({
    items: listEvents(getDb(), { from: String(req.query?.from || ""), to: String(req.query?.to || "") }),
  })));

  app.post("/api/tracker/calendar/events/:id/log", handle("Logging the meeting", (req, res) => {
    const result = logEventToTracker(getDb(), parseId(req.params.id), { categoryId: req.body?.categoryId, note: req.body?.note });
    res.status(201);
    return result;
  }));
};
