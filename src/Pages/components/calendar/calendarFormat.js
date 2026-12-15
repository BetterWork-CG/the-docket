// Display helpers for imported calendar events.

export const formatTime = (iso) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

export const formatRange = (event) => (event.allDay ? "All day" : `${formatTime(event.start)} – ${formatTime(event.end)}`);

export const formatHours = (minutes) => {
  const hours = Math.round((minutes / 60) * 100) / 100;
  return `${hours} h`;
};

export const formatDay = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
};

export const shiftDate = (iso, days) => {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

/** Timed meetings that count as meeting time (not all-day, not marked free). */
export const isMeeting = (event) => !event.allDay && event.busy && event.minutes > 0;
