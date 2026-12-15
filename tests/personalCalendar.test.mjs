import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import express from "express";
import { openTodoDatabase } from "../server/db/todoDatabase.mjs";
import {
  addUrlSource,
  formatMeetingsForDay,
  formatMeetingsForWeek,
  importCalendarFile,
  listEvents,
  listSources,
  logEventToTracker,
  normalizeCalendarUrl,
  refreshUrlSource,
} from "../server/lib/personalCalendar.mjs";
import { listEntries } from "../server/lib/personalTracker.mjs";
import { buildEndOfDayMarkdown, buildWeekInReviewMarkdown } from "../server/lib/workActivity.mjs";
import { registerCalendarRoutes } from "../server/routes/calendarRoutes.mjs";

const withDb = async (run) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "calendar-"));
  const db = openTodoDatabase(dir);
  try { return await run(db); } finally { db.close(); fs.rmSync(dir, { recursive: true, force: true }); }
};

// Floating times (no TZID or Z) are read in this computer's time zone, so local dates stay stable in any test environment.
const now = new Date(2026, 11, 10, 12).getTime();
const ics = (extra = []) => [
  "BEGIN:VCALENDAR",
  "BEGIN:VEVENT", "UID:standup", "DTSTART:20261207T093000", "DTEND:20261207T094500", "RRULE:FREQ=DAILY;COUNT=5", "SUMMARY:Standup", "END:VEVENT",
  "BEGIN:VEVENT", "UID:course", "DTSTART:20261209T130000", "DTEND:20261209T143000", "SUMMARY:Security course", "ORGANIZER;CN=Learning:mailto:l@example.com", "END:VEVENT",
  "BEGIN:VEVENT", "UID:pto", "DTSTART;VALUE=DATE:20261211", "DTEND;VALUE=DATE:20261212", "SUMMARY:Out", "END:VEVENT",
  "BEGIN:VEVENT", "UID:focus", "DTSTART:20261210T150000", "DTEND:20261210T160000", "TRANSP:TRANSPARENT", "SUMMARY:Focus time", "END:VEVENT",
  ...extra,
  "END:VCALENDAR",
].join("\r\n");

test("importing a file stores the week's meetings and re-importing replaces them", async () => {
  await withDb((db) => {
    const first = importCalendarFile(db, { name: "Work", text: ics() }, { now });
    assert.equal(first.imported, 8);
    assert.equal(first.source.kind, "file");
    const week = listEvents(db, { from: "2026-12-07", to: "2026-12-13" });
    assert.deepEqual(week.filter((event) => event.title === "Standup").map((event) => event.localDate), ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"]);
    assert.equal(week.find((event) => event.title === "Security course").minutes, 90);
    assert.equal(week.find((event) => event.title === "Out").allDay, true);
    assert.equal(week.find((event) => event.title === "Out").localDate, "2026-12-11");

    const again = importCalendarFile(db, { sourceId: first.source.id, text: ics(["BEGIN:VEVENT", "UID:new", "DTSTART:20261212T100000", "DTEND:20261212T103000", "SUMMARY:Extra", "END:VEVENT"]) }, { now });
    assert.equal(again.imported, 9);
    assert.equal(listSources(db).length, 1);
    assert.throws(() => importCalendarFile(db, { text: "hello" }), /not an .ics calendar/);
  });
});

test("meetings in End of day and Week in review count only timed, busy meetings", async () => {
  await withDb((db) => {
    importCalendarFile(db, { text: ics() }, { now });
    const day = listEvents(db, { from: "2026-12-09", to: "2026-12-09" });
    assert.equal(formatMeetingsForDay(day), "**Meetings**: 2 (1.75 h): Standup; Security course");
    const week = formatMeetingsForWeek(listEvents(db, { from: "2026-12-07", to: "2026-12-13" })).join("\n");
    assert.match(week, /### Meetings/);
    assert.match(week, /6 meetings, 2.75 h in total/);
    assert.match(week, /Standup ×5/);
    assert.match(week, /2026-12-09 13:00 Security course \(organizer: Learning\)/);
    assert.doesNotMatch(week, /Focus time|Out/);

    const activity = { from: "2026-12-09", to: "2026-12-09", resolved: [], progressed: [], touched: [], open: [], blockers: [], commentsByKey: {}, notices: [] };
    assert.match(buildEndOfDayMarkdown({ activity, meetingsLine: formatMeetingsForDay(day) }), /\*\*Meetings\*\*: 2/);
    assert.match(buildWeekInReviewMarkdown({ activity, meetingLines: ["", "### Meetings", "- x"] }), /### Meetings/);
  });
});

test("a past meeting can be logged once as hours in My Tracker", async () => {
  await withDb((db) => {
    importCalendarFile(db, { text: ics() }, { now });
    const training = db.prepare("SELECT id FROM tracker_categories WHERE name = 'Training'").get().id;
    const course = listEvents(db, { from: "2026-12-09", to: "2026-12-09" }).find((event) => event.title === "Security course");
    const { entry } = logEventToTracker(db, course.id, { categoryId: training });
    assert.equal(entry.amount, 1.5);
    assert.equal(entry.entryDate, "2026-12-09");
    assert.equal(entry.note, "Security course");
    assert.throws(() => logEventToTracker(db, course.id, { categoryId: training }), /already logged/);
    const pto = listEvents(db, { from: "2026-12-11", to: "2026-12-11" }).find((event) => event.allDay);
    assert.throws(() => logEventToTracker(db, pto.id, { categoryId: training }), /start and end time/);
    const days = db.prepare("INSERT INTO tracker_categories (name, unit) VALUES ('Books', 'books') RETURNING id").get().id;
    const standup = listEvents(db, { from: "2026-12-07", to: "2026-12-07" })[0];
    assert.throws(() => logEventToTracker(db, standup.id, { categoryId: days }), /not measured in hours/);

    // Re-importing keeps the "logged" mark.
    importCalendarFile(db, { sourceId: listSources(db)[0].id, text: ics() }, { now });
    const reloaded = listEvents(db, { from: "2026-12-09", to: "2026-12-09" }).find((event) => event.title === "Security course");
    assert.equal(reloaded.loggedEntryId, entry.id);
    assert.equal(listEntries(db, { from: "2026-12-09", to: "2026-12-09" }).length, 1);
  });
});

test("calendar links: https or webcal only, refreshed with the link hidden", async () => {
  assert.equal(normalizeCalendarUrl("webcal://outlook.example.com/owa/calendar/abc/calendar.ics"), "https://outlook.example.com/owa/calendar/abc/calendar.ics");
  assert.throws(() => normalizeCalendarUrl("http://example.com/cal.ics"), /https/);
  assert.throws(() => normalizeCalendarUrl("file:///etc/passwd"), /https/);
  assert.throws(() => normalizeCalendarUrl("https://user:pw@example.com/cal.ics"), /user name/);
  await withDb(async (db) => {
    let body = ics();
    const fetchImpl = async () => new Response(body, { status: 200 });
    const added = await addUrlSource(db, { name: "Published", url: "https://outlook.example.com/owa/calendar/secret-token/calendar.ics" }, { fetchImpl, now });
    assert.equal(added.imported, 8);
    assert.equal(added.source.url, "https://outlook.example.com/…");
    body = "<html>sign in</html>";
    await assert.rejects(refreshUrlSource(db, added.source.id, { fetchImpl, now }), /not an .ics calendar/);
    assert.match(listSources(db)[0].lastError, /not an .ics calendar/);
    await assert.rejects(addUrlSource(db, { url: "https://example.com/x.ics" }, { fetchImpl: async () => new Response("", { status: 404 }), now }), /returned 404/);
    assert.equal(listSources(db).length, 1, "a link that fails on first import is not kept");
  });
});

test("routes import a raw .ics body and log a meeting", async () => {
  await withDb(async (db) => {
    const app = express();
    app.use(express.json());
    registerCalendarRoutes(app, { getDb: () => db });
    const server = await new Promise((resolve) => { const listener = app.listen(0, "127.0.0.1", () => resolve(listener)); });
    const base = `http://127.0.0.1:${server.address().port}`;
    try {
      const imported = await fetch(`${base}/api/tracker/calendar/import?name=Work`, { method: "POST", headers: { "Content-Type": "text/calendar" }, body: ics() });
      assert.equal(imported.status, 201);
      assert.equal((await imported.json()).source.name, "Work");
      const events = (await (await fetch(`${base}/api/tracker/calendar/events?from=2026-12-09&to=2026-12-09`)).json()).items;
      assert.ok(events.length >= 2);
      assert.equal((await fetch(`${base}/api/tracker/calendar/events?from=bad&to=2026-12-09`)).status, 400);
      const training = db.prepare("SELECT id FROM tracker_categories WHERE name = 'Training'").get().id;
      const course = events.find((event) => event.title === "Security course");
      const logged = await fetch(`${base}/api/tracker/calendar/events/${course.id}/log`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ categoryId: training }) });
      assert.equal(logged.status, 201);
      const removed = await fetch(`${base}/api/tracker/calendar/sources/${listSources(db)[0].id}`, { method: "DELETE" });
      assert.equal(removed.status, 200);
      assert.equal(listSources(db).length, 0);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
