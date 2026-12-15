// Minimal iCalendar (.ics) reader for calendar imports: Outlook, Google, Apple and others.
// Reads VEVENTs with time zones (IANA and the Windows names Outlook writes), all-day
// events, common RRULEs (DAILY, WEEKLY with BYDAY, MONTHLY by day or nth weekday,
// YEARLY), EXDATE and moved or cancelled single occurrences (RECURRENCE-ID).
// Everything is expanded inside a date window and returned as plain occurrences.

const DAY_MS = 86400000;
const WEEKDAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const MAX_OCCURRENCES_PER_EVENT = 1500;
const MAX_ITERATIONS = 20000;

// Windows time zone names (as written by Outlook and Exchange) to IANA zones.
const WINDOWS_ZONES = {
  "UTC": "UTC",
  "Coordinated Universal Time": "UTC",
  "GMT Standard Time": "Europe/London",
  "Greenwich Standard Time": "Atlantic/Reykjavik",
  "W. Europe Standard Time": "Europe/Berlin",
  "Central Europe Standard Time": "Europe/Budapest",
  "Central European Standard Time": "Europe/Warsaw",
  "Romance Standard Time": "Europe/Paris",
  "E. Europe Standard Time": "Europe/Chisinau",
  "GTB Standard Time": "Europe/Bucharest",
  "FLE Standard Time": "Europe/Kiev",
  "Russian Standard Time": "Europe/Moscow",
  "Israel Standard Time": "Asia/Jerusalem",
  "South Africa Standard Time": "Africa/Johannesburg",
  "Arabian Standard Time": "Asia/Dubai",
  "Pakistan Standard Time": "Asia/Karachi",
  "India Standard Time": "Asia/Kolkata",
  "Sri Lanka Standard Time": "Asia/Colombo",
  "Bangladesh Standard Time": "Asia/Dhaka",
  "SE Asia Standard Time": "Asia/Bangkok",
  "Singapore Standard Time": "Asia/Singapore",
  "China Standard Time": "Asia/Shanghai",
  "Taipei Standard Time": "Asia/Taipei",
  "Tokyo Standard Time": "Asia/Tokyo",
  "Korea Standard Time": "Asia/Seoul",
  "AUS Eastern Standard Time": "Australia/Sydney",
  "E. Australia Standard Time": "Australia/Brisbane",
  "Cen. Australia Standard Time": "Australia/Adelaide",
  "W. Australia Standard Time": "Australia/Perth",
  "New Zealand Standard Time": "Pacific/Auckland",
  "Hawaiian Standard Time": "Pacific/Honolulu",
  "Alaskan Standard Time": "America/Anchorage",
  "Pacific Standard Time": "America/Los_Angeles",
  "US Mountain Standard Time": "America/Phoenix",
  "Mountain Standard Time": "America/Denver",
  "Central Standard Time": "America/Chicago",
  "Central America Standard Time": "America/Guatemala",
  "Central Standard Time (Mexico)": "America/Mexico_City",
  "Canada Central Standard Time": "America/Regina",
  "Eastern Standard Time": "America/New_York",
  "US Eastern Standard Time": "America/Indianapolis",
  "Eastern Standard Time (Mexico)": "America/Cancun",
  "SA Pacific Standard Time": "America/Bogota",
  "Atlantic Standard Time": "America/Halifax",
  "Newfoundland Standard Time": "America/St_Johns",
  "E. South America Standard Time": "America/Sao_Paulo",
  "Argentina Standard Time": "America/Buenos_Aires",
  "Pacific SA Standard Time": "America/Santiago",
};

const isValidZone = (zone) => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
};

/** Maps a TZID to an IANA zone, or null when it is unknown (then the computer's own zone is used). */
export const resolveTimeZone = (tzid) => {
  if (!tzid) return null;
  const cleaned = String(tzid).replace(/^"|"$/g, "").replace(/^\/[^/]+\/[^/]+\//, "").trim();
  if (WINDOWS_ZONES[cleaned]) return WINDOWS_ZONES[cleaned];
  return isValidZone(cleaned) ? cleaned : null;
};

const zoneOffsetMs = (utcMs, zone) => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(utcMs)).map((part) => [part.type, part.value]));
  const asUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
  return asUtc - Math.floor(utcMs / 1000) * 1000;
};

/** Wall-clock time in a zone (IANA, "UTC", or null for this computer's zone) to epoch ms. */
export const wallToUtc = ({ y, m, d, h = 0, mi = 0, s = 0 }, zone) => {
  if (zone === "UTC") return Date.UTC(y, m - 1, d, h, mi, s);
  if (!zone) return new Date(y, m - 1, d, h, mi, s).getTime();
  const guess = Date.UTC(y, m - 1, d, h, mi, s);
  let utc = guess - zoneOffsetMs(guess, zone);
  const second = guess - zoneOffsetMs(utc, zone);
  if (second !== utc) utc = second;
  return utc;
};

const unescapeText = (value) => String(value || "")
  .replace(/\\n/gi, "\n").replace(/\\([,;\\])/g, "$1").trim();

const parseLine = (line) => {
  let inQuotes = false;
  let colon = -1;
  for (let i = 0; i < line.length; i += 1) {
    if (line[i] === "\"") inQuotes = !inQuotes;
    else if (line[i] === ":" && !inQuotes) { colon = i; break; }
  }
  if (colon < 0) return null;
  const [rawName, ...rawParams] = line.slice(0, colon).split(";");
  const params = {};
  for (const param of rawParams) {
    const eq = param.indexOf("=");
    if (eq > 0) params[param.slice(0, eq).toUpperCase()] = param.slice(eq + 1).replace(/^"|"$/g, "");
  }
  return { name: rawName.toUpperCase(), params, value: line.slice(colon + 1) };
};

const parseDateValue = (value, params = {}) => {
  const text = String(value || "").trim();
  const dateOnly = /^(\d{4})(\d{2})(\d{2})$/.exec(text);
  if (dateOnly || params.VALUE === "DATE") {
    const match = dateOnly || /^(\d{4})(\d{2})(\d{2})/.exec(text);
    if (!match) return null;
    return { allDay: true, wall: { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) }, zone: "UTC" };
  }
  const match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/.exec(text);
  if (!match) return null;
  const wall = { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]), h: Number(match[4]), mi: Number(match[5]), s: Number(match[6] || 0) };
  const zone = match[7] ? "UTC" : resolveTimeZone(params.TZID);
  return { allDay: false, wall, zone, unknownZone: Boolean(params.TZID && !match[7] && !zone) };
};

const parseDuration = (value) => {
  const match = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(value || "").trim());
  if (!match) return null;
  const sign = match[1] === "-" ? -1 : 1;
  const [w, d, h, mi, s] = match.slice(2).map((part) => Number(part || 0));
  return sign * ((((w * 7 + d) * 24 + h) * 60 + mi) * 60 + s) * 1000;
};

const parseRule = (value) => {
  const rule = {};
  for (const part of String(value || "").split(";")) {
    const [key, val] = part.split("=");
    if (key && val !== undefined) rule[key.toUpperCase()] = val;
  }
  return rule;
};

/** Splits .ics text into raw VEVENT property lists. */
export const readEvents = (text) => {
  const lines = String(text || "").replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split("\n");
  const events = [];
  const stack = [];
  let current = null;
  for (const raw of lines) {
    if (!raw.trim()) continue;
    const line = parseLine(raw);
    if (!line) continue;
    if (line.name === "BEGIN") {
      stack.push(line.value.toUpperCase());
      if (line.value.toUpperCase() === "VEVENT") current = [];
      continue;
    }
    if (line.name === "END") {
      const ended = stack.pop();
      if (ended === "VEVENT" && current) { events.push(current); current = null; }
      continue;
    }
    // Properties of nested parts (for example VALARM) are not the event's own.
    if (current && stack.at(-1) === "VEVENT") current.push(line);
  }
  return events;
};

const toEvent = (props) => {
  const one = (name) => props.find((prop) => prop.name === name);
  const all = (name) => props.filter((prop) => prop.name === name);
  const start = one("DTSTART") ? parseDateValue(one("DTSTART").value, one("DTSTART").params) : null;
  if (!start) return null;
  const end = one("DTEND") ? parseDateValue(one("DTEND").value, one("DTEND").params) : null;
  const title = unescapeText(one("SUMMARY")?.value) || "(No title)";
  const status = String(one("STATUS")?.value || "").toUpperCase();
  const exdates = all("EXDATE").flatMap((prop) => prop.value.split(",").map((value) => parseDateValue(value, prop.params)).filter(Boolean));
  const recurrenceId = one("RECURRENCE-ID") ? parseDateValue(one("RECURRENCE-ID").value, one("RECURRENCE-ID").params) : null;
  const organizer = one("ORGANIZER");
  return {
    uid: String(one("UID")?.value || "").trim(),
    title,
    location: unescapeText(one("LOCATION")?.value),
    start,
    end,
    durationMs: one("DURATION") ? parseDuration(one("DURATION").value) : null,
    rule: one("RRULE") ? parseRule(one("RRULE").value) : null,
    exdates,
    recurrenceId,
    cancelled: status === "CANCELLED" || /^(canceled|cancelled):/i.test(title),
    busy: String(one("TRANSP")?.value || "").toUpperCase() !== "TRANSPARENT",
    organizer: unescapeText(organizer?.params?.CN || String(organizer?.value || "").replace(/^mailto:/i, "")),
    unknownZone: Boolean(start.unknownZone),
  };
};

const instantOf = (date) => (date.allDay ? Date.UTC(date.wall.y, date.wall.m - 1, date.wall.d) : wallToUtc(date.wall, date.zone));
const wallDayIndex = ({ y, m, d }) => Math.floor(Date.UTC(y, m - 1, d) / DAY_MS);
const wallFromDayIndex = (index, time) => {
  const date = new Date(index * DAY_MS);
  return { y: date.getUTCFullYear(), m: date.getUTCMonth() + 1, d: date.getUTCDate(), h: time.h || 0, mi: time.mi || 0, s: time.s || 0 };
};
const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

const parseByDay = (value) => String(value || "").split(",").filter(Boolean).map((item) => {
  const match = /^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/.exec(item.trim().toUpperCase());
  return match ? { nth: match[1] ? Number(match[1]) : 0, weekday: WEEKDAYS.indexOf(match[2]) } : null;
}).filter(Boolean);

const nthWeekdayOfMonth = (y, m, weekday, nth) => {
  const days = daysInMonth(y, m);
  const matches = [];
  for (let d = 1; d <= days; d += 1) if (new Date(Date.UTC(y, m - 1, d)).getUTCDay() === weekday) matches.push(d);
  return nth > 0 ? matches[nth - 1] : matches[matches.length + nth];
};

/** Candidate wall dates for a rule, in order, starting at DTSTART. */
function* ruleDates(start, rule) {
  const freq = String(rule.FREQ || "").toUpperCase();
  const interval = Math.max(1, Number(rule.INTERVAL || 1));
  const base = start.wall;
  const byDay = parseByDay(rule.BYDAY);
  const byMonthDay = String(rule.BYMONTHDAY || "").split(",").filter(Boolean).map(Number);
  let iterations = 0;
  if (freq === "DAILY") {
    for (let index = wallDayIndex(base); iterations < MAX_ITERATIONS; index += interval, iterations += 1) {
      const wall = wallFromDayIndex(index, base);
      if (byDay.length && !byDay.some((item) => item.weekday === new Date(index * DAY_MS).getUTCDay())) continue;
      yield wall;
    }
  } else if (freq === "WEEKLY") {
    const days = byDay.length ? byDay.map((item) => item.weekday) : [new Date(wallDayIndex(base) * DAY_MS).getUTCDay()];
    const weekStart = WEEKDAYS.indexOf(String(rule.WKST || "MO").toUpperCase());
    const startIndex = wallDayIndex(base);
    const offset = (new Date(startIndex * DAY_MS).getUTCDay() - weekStart + 7) % 7;
    const orderedDays = [...new Set(days)].sort((a, b) => ((a - weekStart + 7) % 7) - ((b - weekStart + 7) % 7));
    for (let week = startIndex - offset; iterations < MAX_ITERATIONS; week += 7 * interval, iterations += 1) {
      for (const weekday of orderedDays) {
        const index = week + ((weekday - weekStart + 7) % 7);
        if (index >= startIndex) yield wallFromDayIndex(index, base);
      }
    }
  } else if (freq === "MONTHLY") {
    for (let step = 0; iterations < MAX_ITERATIONS; step += interval, iterations += 1) {
      const monthIndex = base.m - 1 + step;
      const y = base.y + Math.floor(monthIndex / 12);
      const m = (monthIndex % 12) + 1;
      let days = [];
      if (byDay.length) days = byDay.map((item) => nthWeekdayOfMonth(y, m, item.weekday, item.nth || Number(rule.BYSETPOS || 1)));
      else if (byMonthDay.length) days = byMonthDay.map((day) => (day < 0 ? daysInMonth(y, m) + day + 1 : day));
      else days = [base.d];
      for (const d of [...new Set(days)].filter((day) => day && day <= daysInMonth(y, m)).sort((a, b) => a - b)) {
        if (wallDayIndex({ y, m, d }) >= wallDayIndex(base)) yield { ...base, y, m, d };
      }
    }
  } else if (freq === "YEARLY") {
    for (let step = 0; iterations < MAX_ITERATIONS; step += interval, iterations += 1) {
      const y = base.y + step;
      if (base.d <= daysInMonth(y, base.m)) yield { ...base, y };
    }
  }
}

const occurrence = (event, startMs, endMs) => ({
  uid: event.uid,
  title: event.title,
  location: event.location,
  organizer: event.organizer,
  allDay: event.start.allDay,
  start: startMs,
  end: endMs,
  busy: event.busy,
});

const durationOf = (event) => {
  if (event.end) return Math.max(0, instantOf(event.end) - instantOf(event.start));
  if (event.durationMs !== null) return Math.max(0, event.durationMs);
  return event.start.allDay ? DAY_MS : 0;
};

/**
 * Parses .ics text into occurrences between windowStart and windowEnd (epoch ms).
 * Returns { occurrences, skipped, unknownZones }. Cancelled meetings are left out.
 */
export const parseIcs = (text, { windowStart, windowEnd }) => {
  const events = readEvents(text).map(toEvent).filter(Boolean);
  const overrides = new Map();
  for (const event of events) {
    if (event.recurrenceId) overrides.set(`${event.uid}|${instantOf(event.recurrenceId)}`, event);
  }
  const out = [];
  let skipped = 0;
  const unknownZones = new Set();
  const inWindow = (startMs, endMs) => endMs >= windowStart && startMs <= windowEnd;

  for (const event of events) {
    if (event.unknownZone) unknownZones.add(event.uid || event.title);
    if (event.recurrenceId) {
      if (event.cancelled) continue;
      const startMs = instantOf(event.start);
      const endMs = startMs + durationOf(event);
      if (inWindow(startMs, endMs)) out.push(occurrence(event, startMs, endMs));
      continue;
    }
    const length = durationOf(event);
    if (!event.rule) {
      if (event.cancelled) continue;
      const startMs = instantOf(event.start);
      if (inWindow(startMs, startMs + length)) out.push(occurrence(event, startMs, startMs + length));
      continue;
    }
    if (event.cancelled) continue;
    const freq = String(event.rule.FREQ || "").toUpperCase();
    if (!["DAILY", "WEEKLY", "MONTHLY", "YEARLY"].includes(freq)) { skipped += 1; continue; }
    const count = event.rule.COUNT ? Number(event.rule.COUNT) : Infinity;
    const until = event.rule.UNTIL ? parseDateValue(event.rule.UNTIL, {}) : null;
    const untilMs = until ? (until.allDay ? Date.UTC(until.wall.y, until.wall.m - 1, until.wall.d) + DAY_MS - 1 : instantOf(until)) : Infinity;
    const excluded = new Set(event.exdates.map(instantOf));
    let seen = 0;
    let kept = 0;
    for (const wall of ruleDates(event.start, event.rule)) {
      const startMs = event.start.allDay ? Date.UTC(wall.y, wall.m - 1, wall.d) : wallToUtc(wall, event.start.zone);
      if (startMs > untilMs || seen >= count || startMs > windowEnd || kept >= MAX_OCCURRENCES_PER_EVENT) break;
      seen += 1;
      if (excluded.has(startMs) || overrides.has(`${event.uid}|${startMs}`)) continue;
      if (inWindow(startMs, startMs + length)) {
        out.push(occurrence(event, startMs, startMs + length));
        kept += 1;
      }
    }
  }
  out.sort((a, b) => a.start - b.start || a.title.localeCompare(b.title));
  return { occurrences: out, skipped, unknownZones: unknownZones.size };
};
