import { isIsoDate } from "./personalTracker.mjs";

// End-of-day notes saved from the End of day draft, one per date, in the personal database.
const TEXT_MAX = 8000;
const badRequest = (message) => Object.assign(new Error(message), { status: 400 });

export const saveEodNote = (db, { date, text } = {}) => {
  if (!isIsoDate(date)) throw badRequest("Date must be YYYY-MM-DD.");
  const value = String(text ?? "").trim();
  if (!value) throw badRequest("The note is empty.");
  if (value.length > TEXT_MAX) throw badRequest(`The note must be ${TEXT_MAX} characters or fewer.`);
  db.prepare(`INSERT INTO eod_notes (note_date, text) VALUES (?, ?)
    ON CONFLICT(note_date) DO UPDATE SET text = excluded.text, updated_at = CURRENT_TIMESTAMP`).run(date, value);
  return { noteDate: date, text: value };
};

export const listEodNotes = (db, { from, to }) => db
  .prepare("SELECT note_date, text FROM eod_notes WHERE note_date >= ? AND note_date <= ? ORDER BY note_date ASC")
  .all(from, to)
  .map((row) => ({ noteDate: row.note_date, text: row.text }));
