import { test } from "node:test";
import assert from "node:assert/strict";
import { parseIcs, resolveTimeZone, wallToUtc } from "../server/lib/icsCalendar.mjs";

const window = { windowStart: Date.UTC(2026, 10, 1), windowEnd: Date.UTC(2027, 0, 31) };
const iso = (ms) => new Date(ms).toISOString();
const cal = (...events) => ["BEGIN:VCALENDAR", "VERSION:2.0", ...events.flat(), "END:VCALENDAR"].join("\r\n");
const vevent = (...lines) => ["BEGIN:VEVENT", ...lines, "END:VEVENT"];

test("time zones: Outlook Windows names, IANA names and UTC", () => {
  assert.equal(resolveTimeZone("Eastern Standard Time"), "America/New_York");
  assert.equal(resolveTimeZone("\"Mountain Standard Time\""), "America/Denver");
  assert.equal(resolveTimeZone("Europe/London"), "Europe/London");
  assert.equal(resolveTimeZone("Not A Zone"), null);
  assert.equal(iso(wallToUtc({ y: 2026, m: 12, d: 10, h: 9 }, "America/New_York")), "2026-12-10T14:00:00.000Z");
  assert.equal(iso(wallToUtc({ y: 2026, m: 7, d: 10, h: 9 }, "America/New_York")), "2026-07-10T13:00:00.000Z", "daylight saving time");
});

test("single, all-day, folded, escaped and cancelled events", () => {
  const { occurrences } = parseIcs(cal(
    vevent("UID:a", "DTSTART;TZID=Eastern Standard Time:20261210T090000", "DTEND;TZID=Eastern Standard Time:20261210T100000",
      "SUMMARY:Design review\\, part 2", " continued", "LOCATION:Room 4", "ORGANIZER;CN=Pat Lee:mailto:pat@example.com",
      "BEGIN:VALARM", "TRIGGER:-PT15M", "SUMMARY:Reminder", "END:VALARM"),
    vevent("UID:b", "DTSTART;VALUE=DATE:20261224", "DTEND;VALUE=DATE:20261225", "SUMMARY:Holiday", "TRANSP:TRANSPARENT"),
    vevent("UID:c", "DTSTART:20261211T150000Z", "DURATION:PT30M", "SUMMARY:Canceled: Sync"),
    vevent("UID:d", "DTSTART:20261212T150000Z", "DTEND:20261212T160000Z", "STATUS:CANCELLED", "SUMMARY:Gone"),
    vevent("UID:e", "DTSTART:20250101T150000Z", "DTEND:20250101T160000Z", "SUMMARY:Too old"),
  ), window);
  assert.equal(occurrences.length, 2);
  const [review, holiday] = occurrences;
  assert.equal(review.title, "Design review, part 2continued");
  assert.equal(review.location, "Room 4");
  assert.equal(review.organizer, "Pat Lee");
  assert.equal(iso(review.start), "2026-12-10T14:00:00.000Z");
  assert.equal(review.end - review.start, 3600000);
  assert.equal(holiday.allDay, true);
  assert.equal(holiday.busy, false);
});

test("weekly standup with BYDAY, EXDATE, a moved and a cancelled occurrence", () => {
  const { occurrences } = parseIcs(cal(
    vevent("UID:standup", "DTSTART;TZID=America/Chicago:20261130T093000", "DTEND;TZID=America/Chicago:20261130T094500",
      "RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR;UNTIL=20261211T235959Z", "EXDATE;TZID=America/Chicago:20261202T093000", "SUMMARY:Standup"),
    vevent("UID:standup", "RECURRENCE-ID;TZID=America/Chicago:20261204T093000", "DTSTART;TZID=America/Chicago:20261204T110000",
      "DTEND;TZID=America/Chicago:20261204T111500", "SUMMARY:Standup (moved)"),
    vevent("UID:standup", "RECURRENCE-ID;TZID=America/Chicago:20261209T093000", "DTSTART;TZID=America/Chicago:20261209T093000",
      "DTEND;TZID=America/Chicago:20261209T094500", "STATUS:CANCELLED", "SUMMARY:Standup"),
  ), window);
  assert.deepEqual(occurrences.map((item) => `${iso(item.start).slice(0, 16)} ${item.title}`), [
    "2026-11-30T15:30 Standup",
    "2026-12-04T17:00 Standup (moved)",
    "2026-12-07T15:30 Standup",
    "2026-12-11T15:30 Standup",
  ]);
});

test("daily with COUNT, monthly nth weekday, monthly by day and yearly", () => {
  const { occurrences } = parseIcs(cal(
    vevent("UID:d", "DTSTART:20261201T140000Z", "DTEND:20261201T141500Z", "RRULE:FREQ=DAILY;INTERVAL=2;COUNT=3", "SUMMARY:Every other day"),
    vevent("UID:m", "DTSTART:20261110T170000Z", "DTEND:20261110T180000Z", "RRULE:FREQ=MONTHLY;BYDAY=2TU;COUNT=3", "SUMMARY:Second Tuesday"),
    vevent("UID:l", "DTSTART:20261130T170000Z", "DTEND:20261130T180000Z", "RRULE:FREQ=MONTHLY;BYDAY=-1FR", "SUMMARY:Last Friday"),
    vevent("UID:y", "DTSTART;VALUE=DATE:20201215", "RRULE:FREQ=YEARLY", "SUMMARY:Anniversary"),
  ), window);
  const titled = (title) => occurrences.filter((item) => item.title === title).map((item) => iso(item.start).slice(0, 10));
  assert.deepEqual(titled("Every other day"), ["2026-12-01", "2026-12-03", "2026-12-05"]);
  assert.deepEqual(titled("Second Tuesday"), ["2026-11-10", "2026-12-08", "2027-01-12"]);
  assert.deepEqual(titled("Last Friday"), ["2026-12-25", "2027-01-29"]);
  assert.deepEqual(titled("Anniversary"), ["2026-12-15"]);
});

test("unsupported rules and unknown zones are counted, not fatal", () => {
  const result = parseIcs(cal(
    vevent("UID:h", "DTSTART:20261201T140000Z", "RRULE:FREQ=HOURLY", "SUMMARY:Odd"),
    vevent("UID:z", "DTSTART;TZID=Mars Standard Time:20261201T090000", "DTEND;TZID=Mars Standard Time:20261201T100000", "SUMMARY:Somewhere"),
  ), window);
  assert.equal(result.skipped, 1);
  assert.equal(result.unknownZones, 1);
  assert.equal(result.occurrences.length, 1);
  assert.deepEqual(parseIcs("not a calendar", window).occurrences, []);
});
