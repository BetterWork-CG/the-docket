import { parseIcs } from "./icsCalendar.mjs";
import { createEntry, isIsoDate, round2 } from "./personalTracker.mjs";

// Imported calendars (personal database). A calendar is an .ics file the user exported,
// or a published .ics link The Docket can refresh. Events are kept from about 13 months
// back (for review evidence) to 3 months ahead. Re-importing replaces a calendar's events.

const DAY_MS = 86400000;
export const WINDOW_PAST_DAYS = 400;
export const WINDOW_FUTURE_DAYS = 90;
export const ICS_MAX_BYTES = 10 * 1024 * 1024;
const MAX_SOURCES = 10;
const NAME_MAX = 80;
const FETCH_TIMEOUT_MS = 20000;
const MAX_EVENTS = 20000;

const badRequest = (message) => Object.assign(new Error(message), { status: 400 });
const notFound = (message) => Object.assign(new Error(message), { status: 404 });

const pad = (value) => String(value).padStart(2, "0");
/** Local calendar date (this computer's time zone) of an instant. */
export const localDateOf = (ms) => {
  const date = new Date(ms);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};
const localMidnight = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).getTime();
};

const mapSource = (row) => ({
  id: row.id,
  name: row.name,
  kind: row.kind,
  url: row.url ? row.url.replace(/^(https:\/\/[^/]+\/).*$/, "$1…") : "",
  importedAt: row.imported_at || null,
  eventCount: row.event_count,
  lastError: row.last_error || "",
});

export const listSources = (db) => db.prepare("SELECT * FROM calendar_sources ORDER BY id ASC").all().map(mapSource);

const getSourceRow = (db, id) => {
  const row = db.prepare("SELECT * FROM calendar_sources WHERE id = ?").get(id);
  if (!row) throw notFound("That calendar no longer exists.");
  return row;
};

const cleanName = (value, fallback) => {
  const name = String(value ?? "").trim() || fallback;
  if (name.length > NAME_MAX) throw badRequest(`Name must be ${NAME_MAX} characters or fewer.`);
  return name;
};

/** Accepts https:// and webcal:// links (webcal is fetched over https). */
export const normalizeCalendarUrl = (value) => {
  const text = String(value || "").trim().replace(/^webcals?:\/\//i, "https://");
  let url;
  try { url = new URL(text); } catch { throw badRequest("Enter the calendar's https:// or webcal:// link."); }
  if (url.protocol !== "https:") throw badRequest("The calendar link must start with https:// or webcal://.");
  if (url.username || url.password) throw badRequest("Use a link without a user name or password in it.");
  return url.toString();
};

const assertRoom = (db) => {
  if (db.prepare("SELECT COUNT(*) AS n FROM calendar_sources").get().n >= MAX_SOURCES) {
    throw badRequest(`You can import up to ${MAX_SOURCES} calendars. Remove one first.`);
  }
};

/** Replaces a calendar's events with the ones in the .ics text. */
export const importIcsText = (db, sourceId, text, { now = Date.now() } = {}) => {
  const body = String(text || "");
  if (!/BEGIN:VCALENDAR/i.test(body)) throw badRequest("That file is not an .ics calendar.");
  if (Buffer.byteLength(body, "utf8") > ICS_MAX_BYTES) throw badRequest("That calendar file is larger than 10 MB.");
  const windowStart = now - WINDOW_PAST_DAYS * DAY_MS;
  const windowEnd = now + WINDOW_FUTURE_DAYS * DAY_MS;
  const { occurrences, skipped, unknownZones } = parseIcs(body, { windowStart, windowEnd });
  const kept = occurrences.slice(0, MAX_EVENTS);
  db.transaction(() => {
    const logged = new Map(db.prepare("SELECT uid, start_at, logged_entry_id FROM calendar_events WHERE source_id = ? AND logged_entry_id IS NOT NULL")
      .all(sourceId).map((row) => [`${row.uid}|${row.start_at}`, row.logged_entry_id]));
    db.prepare("DELETE FROM calendar_events WHERE source_id = ?").run(sourceId);
    const insert = db.prepare(`INSERT INTO calendar_events (source_id, uid, title, location, organizer, start_at, end_at, all_day, busy, logged_entry_id)
      VALUES (@sourceId, @uid, @title, @location, @organizer, @startAt, @endAt, @allDay, @busy, @logged)`);
    for (const item of kept) {
      const startAt = new Date(item.start).toISOString();
      insert.run({
        sourceId,
        uid: item.uid,
        title: item.title.slice(0, 300),
        location: item.location.slice(0, 300),
        organizer: item.organizer.slice(0, 120),
        startAt,
        endAt: new Date(item.end).toISOString(),
        allDay: item.allDay ? 1 : 0,
        busy: item.busy ? 1 : 0,
        logged: logged.get(`${item.uid}|${startAt}`) ?? null,
      });
    }
    db.prepare("UPDATE calendar_sources SET imported_at = ?, event_count = ?, last_error = '' WHERE id = ?")
      .run(new Date(now).toISOString(), kept.length, sourceId);
  })();
  return { source: mapSource(getSourceRow(db, sourceId)), imported: kept.length, skipped, unknownZones, truncated: occurrences.length > kept.length };
};

export const importCalendarFile = (db, { sourceId = null, name, text }, options) => {
  let id = sourceId ? getSourceRow(db, Number(sourceId)).id : null;
  if (id && getSourceRow(db, id).kind !== "file") throw badRequest("That calendar comes from a link. Use Refresh instead.");
  if (!/BEGIN:VCALENDAR/i.test(String(text || ""))) throw badRequest("That file is not an .ics calendar.");
  if (!id) {
    assertRoom(db);
    id = db.prepare("INSERT INTO calendar_sources (name, kind) VALUES (?, 'file') RETURNING id").get(cleanName(name, "My calendar")).id;
  } else if (name) {
    db.prepare("UPDATE calendar_sources SET name = ? WHERE id = ?").run(cleanName(name, "My calendar"), id);
  }
  return importIcsText(db, id, text, options);
};

export const fetchIcsText = async (url, { fetchImpl = globalThis.fetch } = {}) => {
  let response;
  try {
    response = await fetchImpl(url, { headers: { Accept: "text/calendar, */*" }, redirect: "follow", signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  } catch (error) {
    throw Object.assign(new Error(`Could not download the calendar (${error?.name === "TimeoutError" ? "timed out" : "network error"}).`), { status: 502 });
  }
  if (!response.ok) throw Object.assign(new Error(`The calendar link returned ${response.status}.`), { status: 502 });
  const declared = Number(response.headers?.get?.("content-length") || 0);
  if (declared > ICS_MAX_BYTES) throw badRequest("That calendar is larger than 10 MB.");
  const text = await response.text();
  if (Buffer.byteLength(text, "utf8") > ICS_MAX_BYTES) throw badRequest("That calendar is larger than 10 MB.");
  return text;
};

export const refreshUrlSource = async (db, id, { fetchImpl, now } = {}) => {
  const row = getSourceRow(db, id);
  if (row.kind !== "url") throw badRequest("That calendar was imported from a file. Import the file again to update it.");
  try {
    const text = await fetchIcsText(row.url, { fetchImpl });
    return importIcsText(db, id, text, { now });
  } catch (error) {
    db.prepare("UPDATE calendar_sources SET last_error = ? WHERE id = ?").run(String(error?.message || error).slice(0, 300), id);
    throw error;
  }
};

export const addUrlSource = async (db, { name, url }, options = {}) => {
  const clean = normalizeCalendarUrl(url);
  assertRoom(db);
  const id = db.prepare("INSERT INTO calendar_sources (name, kind, url) VALUES (?, 'url', ?) RETURNING id").get(cleanName(name, "My calendar"), clean).id;
  try {
    return await refreshUrlSource(db, id, options);
  } catch (error) {
    deleteSource(db, id);
    throw error;
  }
};

export const deleteSource = (db, id) => {
  getSourceRow(db, id);
  db.transaction(() => {
    db.prepare("DELETE FROM calendar_events WHERE source_id = ?").run(id);
    db.prepare("DELETE FROM calendar_sources WHERE id = ?").run(id);
  })();
  return { ok: true };
};

const mapEvent = (row) => {
  const start = Date.parse(row.start_at);
  const end = Date.parse(row.end_at);
  const allDay = row.all_day === 1;
  return {
    id: row.id,
    title: row.title,
    location: row.location,
    organizer: row.organizer,
    start: row.start_at,
    end: row.end_at,
    allDay,
    busy: row.busy === 1,
    // All-day events are stored at UTC midnight of their calendar date.
    localDate: allDay ? row.start_at.slice(0, 10) : localDateOf(start),
    minutes: allDay ? 0 : Math.round((end - start) / 60000),
    calendar: row.source_name,
    loggedEntryId: row.logged_entry_id ?? null,
  };
};

/** Events whose local date is between from and to (inclusive), soonest first. */
export const listEvents = (db, { from, to }) => {
  if (!isIsoDate(from) || !isIsoDate(to)) throw badRequest("from and to must be YYYY-MM-DD.");
  if (to < from) throw badRequest("to must be on or after from.");
  const padStart = new Date(localMidnight(from) - DAY_MS).toISOString();
  const padEnd = new Date(localMidnight(to) + 2 * DAY_MS).toISOString();
  return db.prepare(`SELECT e.*, s.name AS source_name FROM calendar_events e JOIN calendar_sources s ON s.id = e.source_id
    WHERE e.start_at < ? AND e.end_at >= ? ORDER BY e.start_at ASC, e.title ASC`)
    .all(padEnd, padStart)
    .map(mapEvent)
    .filter((event) => event.localDate >= from && event.localDate <= to);
};

export const hasCalendars = (db) => db.prepare("SELECT 1 FROM calendar_sources LIMIT 1").get() !== undefined;

/** Timed, busy meetings only (all-day and free events are not meeting time). */
export const meetingsOnly = (events) => events.filter((event) => !event.allDay && event.busy && event.minutes > 0);

const hours = (minutes) => `${round2(minutes / 60)} h`;
const localTime = (iso) => {
  const date = new Date(iso);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

/** One line for End of day, or "" when there were no meetings. */
export const formatMeetingsForDay = (events) => {
  const meetings = meetingsOnly(events);
  if (!meetings.length) return "";
  const total = meetings.reduce((sum, event) => sum + event.minutes, 0);
  const titles = [...new Set(meetings.map((event) => event.title))].slice(0, 8);
  return `**Meetings**: ${meetings.length} (${hours(total)}): ${titles.join("; ")}`;
};

/** A Week in review section: totals, per day, recurring meetings grouped, one-off meetings listed. */
export const formatMeetingsForWeek = (events) => {
  const meetings = meetingsOnly(events);
  if (!meetings.length) return [];
  const total = meetings.reduce((sum, event) => sum + event.minutes, 0);
  const byDay = new Map();
  const byTitle = new Map();
  for (const event of meetings) {
    byDay.set(event.localDate, (byDay.get(event.localDate) || 0) + event.minutes);
    if (!byTitle.has(event.title)) byTitle.set(event.title, []);
    byTitle.get(event.title).push(event);
  }
  const lines = ["", "### Meetings", `- ${meetings.length} meetings, ${hours(total)} in total`];
  lines.push(`- By day: ${[...byDay].map(([date, minutes]) => `${date} ${hours(minutes)}`).join(", ")}`);
  const repeated = [...byTitle].filter(([, list]) => list.length > 1);
  const oneOff = [...byTitle].filter(([, list]) => list.length === 1).map(([, [event]]) => event);
  for (const [title, list] of repeated.slice(0, 10)) lines.push(`- ${title} ×${list.length}`);
  for (const event of oneOff.slice(0, 20)) {
    lines.push(`- ${event.localDate} ${localTime(event.start)} ${event.title}${event.organizer ? ` (organizer: ${event.organizer})` : ""}`);
  }
  if (oneOff.length > 20) lines.push(`- …and ${oneOff.length - 20} more`);
  return lines;
};

/** Logs a past meeting's length as a My Tracker entry (for example a training session). */
export const logEventToTracker = (db, eventId, { categoryId, note } = {}) => {
  const row = db.prepare("SELECT e.*, s.name AS source_name FROM calendar_events e JOIN calendar_sources s ON s.id = e.source_id WHERE e.id = ?").get(eventId);
  if (!row) throw notFound("That meeting is no longer in your imported calendar. Refresh and try again.");
  const event = mapEvent(row);
  if (event.allDay || event.minutes <= 0) throw badRequest("Only meetings with a start and end time can be logged.");
  if (event.loggedEntryId && db.prepare("SELECT id FROM tracker_entries WHERE id = ?").get(event.loggedEntryId)) {
    throw badRequest("This meeting is already logged in My Tracker.");
  }
  const category = db.prepare("SELECT * FROM tracker_categories WHERE id = ?").get(Number(categoryId));
  if (!category) throw badRequest("Choose a My Tracker category.");
  if (!/^hours?$/i.test(String(category.unit || "").trim())) throw badRequest(`"${category.name}" is not measured in hours, so a meeting can't be logged there.`);
  const entry = createEntry(db, {
    categoryId: category.id,
    entryDate: event.localDate,
    amount: round2(event.minutes / 60),
    note: String(note ?? "").trim() || event.title,
  });
  db.prepare("UPDATE calendar_events SET logged_entry_id = ? WHERE id = ?").run(entry.id, eventId);
  return { entry, event: { ...event, loggedEntryId: entry.id } };
};
