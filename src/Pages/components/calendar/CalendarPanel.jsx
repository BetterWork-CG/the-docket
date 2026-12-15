import React from "react";
import {
  addCalendarLink,
  fetchCalendarEvents,
  fetchCalendarSources,
  importCalendarFile,
  logMeetingToTracker,
  refreshCalendar,
  removeCalendar,
} from "../../../services/jiraClient";
import { localToday } from "../../../utils/trackerView";
import { formatDay, formatHours, formatRange, isMeeting, shiftDate } from "./calendarFormat";
import "./calendar.css";

const RANGES = [7, 14, 30];

const importedLabel = (source) => {
  if (!source.importedAt) return "Not imported yet";
  const when = new Date(source.importedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
  return `${source.eventCount} events, updated ${when}`;
};

const importSummary = (result) => {
  const parts = [`Imported ${result.imported} events into “${result.source.name}”.`];
  if (result.skipped) parts.push(`${result.skipped} repeating meeting${result.skipped === 1 ? " has" : "s have"} a pattern The Docket can't read and ${result.skipped === 1 ? "was" : "were"} skipped.`);
  if (result.unknownZones) parts.push(`${result.unknownZones} meeting${result.unknownZones === 1 ? " uses" : "s use"} an unknown time zone and ${result.unknownZones === 1 ? "is" : "are"} shown in this computer's time zone.`);
  return parts.join(" ");
};

/** My Tracker > Calendar: import calendars, see recent meetings, log one as hours. */
const CalendarPanel = ({ categories = [], onLogged }) => {
  const today = localToday();
  const fileInput = React.useRef(null);
  const [sources, setSources] = React.useState([]);
  const [events, setEvents] = React.useState([]);
  const [days, setDays] = React.useState(14);
  const [filter, setFilter] = React.useState("");
  const [busy, setBusy] = React.useState("");
  const [error, setError] = React.useState("");
  const [notice, setNotice] = React.useState("");
  const [linkForm, setLinkForm] = React.useState(null);
  const [reimportId, setReimportId] = React.useState(null);
  const [logging, setLogging] = React.useState(null);

  const hourCategories = categories.filter((category) => !category.archived && /^hours?$/i.test(category.unit || ""));

  const load = React.useCallback(async () => {
    const list = await fetchCalendarSources();
    setSources(list);
    setEvents(list.length ? await fetchCalendarEvents({ from: shiftDate(today, -(days - 1)), to: today }) : []);
  }, [days, today]);

  React.useEffect(() => { void load().catch((err) => setError(err.message)); }, [load]);

  const run = async (label, action) => {
    setBusy(label);
    setError("");
    setNotice("");
    try {
      const message = await action();
      await load();
      if (message) setNotice(message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "That did not work. Try again.");
    } finally {
      setBusy("");
    }
  };

  const onFile = (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const sourceId = reimportId;
    setReimportId(null);
    void run("import", async () => importSummary(await importCalendarFile(file, { name: sourceId ? "" : file.name.replace(/\.ics$/i, ""), sourceId })));
  };

  const pickFile = (sourceId = null) => {
    setReimportId(sourceId);
    fileInput.current?.click();
  };

  const meetings = events.filter((event) => !event.allDay && (!filter || `${event.title} ${event.organizer}`.toLowerCase().includes(filter.toLowerCase())));
  const byDay = new Map();
  for (const event of [...meetings].reverse()) {
    if (!byDay.has(event.localDate)) byDay.set(event.localDate, []);
    byDay.get(event.localDate).push(event);
  }
  const totalMinutes = meetings.filter(isMeeting).reduce((sum, event) => sum + event.minutes, 0);

  return (
    <div className="cal-panel">
      <p className="mt-card-meta">
        Import your calendar to see today's meetings on Task Management, count meeting time in End of day and Week in review,
        and log a training session to My Tracker in one click. Stored only on this computer.
      </p>
      <details className="cal-howto">
        <summary>How do I get an .ics file or link?</summary>
        <ul>
          <li><strong>Outlook for Windows (classic)</strong>: open Calendar, then File → Save Calendar. Choose More Options, pick a date range (for example the last 12 months) and Full details, then save the .ics file.</li>
          <li><strong>Outlook on the web or new Outlook</strong>: Settings → Calendar → Shared calendars → Publish a calendar, then copy the ICS link. Your organization may turn this off; if so, use a file.</li>
          <li><strong>Apple Calendar</strong>: select the calendar, then File → Export → Export.</li>
          <li><strong>Google Calendar</strong>: Settings → Import &amp; export → Export, or copy the calendar's secret address in iCal format.</li>
        </ul>
        <p className="mt-card-meta">A published link is private: anyone who has it can see your calendar. The Docket shows only its site name after you add it.</p>
      </details>

      <div className="mt-toolbar">
        <button type="button" className="mt-button mt-button-primary" onClick={() => pickFile()} disabled={Boolean(busy)}>
          {busy === "import" ? "Importing…" : "Import .ics file"}
        </button>
        <button type="button" className="mt-button" onClick={() => setLinkForm({ name: "", url: "" })} disabled={Boolean(busy) || Boolean(linkForm)}>Add a calendar link</button>
        <input ref={fileInput} type="file" accept=".ics,text/calendar" hidden onChange={onFile} />
      </div>

      {linkForm ? (
        <form
          className="cal-link-form"
          onSubmit={(event) => {
            event.preventDefault();
            void run("link", async () => {
              const result = await addCalendarLink(linkForm);
              setLinkForm(null);
              return importSummary(result);
            });
          }}
        >
          <label>Name <input type="text" value={linkForm.name} maxLength={80} placeholder="Work calendar" onChange={(e) => setLinkForm({ ...linkForm, name: e.target.value })} /></label>
          <label className="cal-link-url">ICS link <input type="url" required value={linkForm.url} placeholder="https://… or webcal://…" onChange={(e) => setLinkForm({ ...linkForm, url: e.target.value })} /></label>
          <button type="submit" className="mt-button mt-button-primary" disabled={busy === "link"}>{busy === "link" ? "Adding…" : "Add"}</button>
          <button type="button" className="mt-button" onClick={() => setLinkForm(null)}>Cancel</button>
        </form>
      ) : null}

      {error ? <p className="ww-todo-error" role="alert">{error}</p> : null}
      {notice ? <p className="mt-notice" role="status">{notice}</p> : null}

      {sources.length ? (
        <ul className="cal-sources">
          {sources.map((source) => (
            <li key={source.id}>
              <span className="cal-title">{source.name}</span>
              <span className="cal-meta">{source.kind === "url" ? `Link (${source.url})` : "File"} · {importedLabel(source)}</span>
              {source.lastError ? <span className="cal-error">Last refresh failed: {source.lastError}</span> : null}
              <span className="cal-actions">
                {source.kind === "url"
                  ? <button type="button" className="mt-button" disabled={Boolean(busy)} onClick={() => run(`refresh-${source.id}`, async () => importSummary(await refreshCalendar(source.id)))}>{busy === `refresh-${source.id}` ? "Refreshing…" : "Refresh"}</button>
                  : <button type="button" className="mt-button" disabled={Boolean(busy)} onClick={() => pickFile(source.id)}>Import file again</button>}
                <button
                  type="button"
                  className="mt-button"
                  disabled={Boolean(busy)}
                  onClick={() => {
                    if (!window.confirm(`Remove “${source.name}” and its meetings from The Docket? Entries you already logged in My Tracker stay.`)) return;
                    void run("remove", async () => { await removeCalendar(source.id); return "Removed."; });
                  }}
                >Remove</button>
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      {sources.length ? (
        <>
          <div className="cal-filters">
            <label>Show
              <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
                {RANGES.map((value) => <option key={value} value={value}>Last {value} days</option>)}
              </select>
            </label>
            <label>Find <input type="search" value={filter} placeholder="Course, review, 1:1…" onChange={(e) => setFilter(e.target.value)} /></label>
            <span className="mt-card-meta">{meetings.length} meetings, {formatHours(totalMinutes)}</span>
          </div>
          {byDay.size ? (
            <div className="cal-days">
              {[...byDay].map(([date, list]) => (
                <section key={date} className="cal-day">
                  <h4>{formatDay(date)}</h4>
                  <ul>
                    {list.slice().reverse().map((event) => (
                      <li key={event.id} className={`cal-row${event.busy ? "" : " is-free"}`}>
                        <span className="cal-time">{formatRange(event)}</span>
                        <span className="cal-title">{event.title}</span>
                        <span className="cal-meta">{formatHours(event.minutes)}{event.organizer ? ` · ${event.organizer}` : ""}</span>
                        <span className="cal-actions">
                          {event.loggedEntryId ? <span className="cal-logged">✓ Logged</span> : null}
                          {!event.loggedEntryId && logging?.id !== event.id ? (
                            <button type="button" className="mt-button" disabled={!hourCategories.length || Date.parse(event.start) > Date.now()} title={hourCategories.length ? "Log this meeting's length in My Tracker" : "Add a category measured in hours first"} onClick={() => setLogging({ id: event.id, categoryId: String(hourCategories[0]?.id || "") })}>Log to tracker</button>
                          ) : null}
                          {logging?.id === event.id ? (
                            <>
                              <select aria-label="Category" value={logging.categoryId} onChange={(e) => setLogging({ ...logging, categoryId: e.target.value })}>
                                {hourCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                              </select>
                              <button
                                type="button"
                                className="mt-button mt-button-primary"
                                disabled={busy === "log"}
                                onClick={() => run("log", async () => {
                                  const { entry } = await logMeetingToTracker(event.id, { categoryId: Number(logging.categoryId) });
                                  setLogging(null);
                                  onLogged?.();
                                  return `Logged ${entry.amount} h on ${entry.entryDate}.`;
                                })}
                              >Log {formatHours(event.minutes)}</button>
                              <button type="button" className="mt-button" onClick={() => setLogging(null)}>Cancel</button>
                            </>
                          ) : null}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          ) : (
            <p className="mt-card-meta">No meetings in this range{filter ? " match your search" : ""}.</p>
          )}
        </>
      ) : null}
    </div>
  );
};

export default CalendarPanel;
