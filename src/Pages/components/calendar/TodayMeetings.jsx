import React from "react";
import { FiCalendar } from "react-icons/fi";
import CollapsibleSection from "../../../Components/CollapsibleSection";
import { fetchCalendarEvents, fetchCalendarSources } from "../../../services/jiraClient";
import { localToday } from "../../../utils/trackerView";
import { formatHours, formatRange, isMeeting } from "./calendarFormat";
import "./calendar.css";

const REFRESH_MS = 60000;

/** Today's meetings on Task Management. Hidden until a calendar is imported on My Tracker. */
const TodayMeetings = () => {
  const [events, setEvents] = React.useState([]);
  const [hasCalendar, setHasCalendar] = React.useState(false);
  const [now, setNow] = React.useState(() => Date.now());

  const load = React.useCallback(async () => {
    try {
      const sources = await fetchCalendarSources();
      setHasCalendar(sources.length > 0);
      if (!sources.length) return;
      const today = localToday();
      setEvents(await fetchCalendarEvents({ from: today, to: today }));
    } catch {
      // Calendar is optional; leave the section hidden on errors.
    }
  }, []);

  React.useEffect(() => {
    void load();
    const timer = setInterval(() => { setNow(Date.now()); void load(); }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  if (!hasCalendar) return null;
  const meetings = events.filter(isMeeting);
  const total = meetings.reduce((sum, event) => sum + event.minutes, 0);
  const nextId = events.find((event) => !event.allDay && Date.parse(event.start) > now)?.id;

  return (
    <CollapsibleSection icon={<FiCalendar />} title={`Today's meetings${meetings.length ? ` (${meetings.length}, ${formatHours(total)})` : ""}`} storageKey="task-management-today-meetings-open" defaultOpen>
      {events.length ? (
        <ul className="cal-today">
          {events.map((event) => {
            const isNow = !event.allDay && Date.parse(event.start) <= now && Date.parse(event.end) > now;
            const past = !event.allDay && Date.parse(event.end) <= now;
            return (
              <li key={event.id} className={`cal-today-item${isNow ? " is-now" : ""}${past ? " is-past" : ""}${!event.busy ? " is-free" : ""}`}>
                <span className="cal-time">{formatRange(event)}</span>
                <span className="cal-title">{event.title}</span>
                {isNow ? <span className="cal-badge">Now</span> : null}
                {event.id === nextId ? <span className="cal-badge cal-badge-next">Next</span> : null}
                {event.location ? <span className="cal-meta">{event.location}</span> : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-card-meta">No meetings today in your imported calendar.</p>
      )}
    </CollapsibleSection>
  );
};

export default TodayMeetings;
