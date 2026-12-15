import React from "react";
import { Modal } from "semantic-ui-react";
import {
  fetchEndOfDay,
  fetchWeekInReview,
  polishReview,
  saveEndOfDay,
  saveWeekInReview,
} from "../../../services/jiraClient";
import { localToday } from "../../../utils/trackerView";
import "../../myTracker.css";
import "./review.css";

const MODES = {
  week: {
    title: "Week in review",
    dateLabel: "Any day in the week",
    intro: "Builds a summary of the week from Jira (what you resolved, moved forward and commented on), your To-Dos, tracked time, praise and end-of-day notes. Edit it, then save it to Past Reports so your 1:1 Prep and PWB Review can use it later.",
    saveLabel: "Save to Past Reports",
    savedMessage: (result) => `Saved to Past Reports as the week of ${result.from}.`,
  },
  day: {
    title: "End of day",
    dateLabel: "Day",
    intro: "Drafts Done today, Next and Blockers from your Jira activity and To-Dos. Copy it into Teams or email, or save it so Week in review picks it up.",
    saveLabel: "Save for Week in review",
    savedMessage: (result) => `Saved for ${result.noteDate}. Week in review will include it.`,
  },
};

/** Builds, edits, polishes and saves a Week in review or End of day draft. Nothing runs until Build. */
const ReviewDraftDialog = ({ open, onClose, mode = "week" }) => {
  const config = MODES[mode] || MODES.week;
  const [date, setDate] = React.useState(localToday());
  const [text, setText] = React.useState("");
  const [range, setRange] = React.useState(null);
  const [saved, setSaved] = React.useState(null);
  const [notices, setNotices] = React.useState([]);
  const [busy, setBusy] = React.useState("");
  const [error, setError] = React.useState("");
  const [status, setStatus] = React.useState("");
  const [polished, setPolished] = React.useState(false);
  const [original, setOriginal] = React.useState("");

  React.useEffect(() => {
    if (!open) return;
    setDate(localToday());
    setText("");
    setRange(null);
    setSaved(null);
    setNotices([]);
    setError("");
    setStatus("");
    setPolished(false);
    setOriginal("");
  }, [open]);

  const act = async (label, action) => {
    setBusy(label);
    setError("");
    setStatus("");
    try {
      await action();
    } catch (actionError) {
      setError(actionError.message);
    } finally {
      setBusy("");
    }
  };

  const build = () => act("build", async () => {
    if (mode === "week") {
      const result = await fetchWeekInReview(date);
      setRange({ from: result.from, to: result.to });
      setSaved(result.saved);
      setText(result.markdown || "");
      setNotices(result.notices || []);
    } else {
      const result = await fetchEndOfDay(date);
      setRange({ from: result.date, to: result.date });
      setText(result.markdown || "");
      setNotices(result.notices || []);
    }
    setPolished(false);
    setOriginal("");
  });

  const polish = () => act("polish", async () => {
    const result = await polishReview({ kind: mode, markdown: text });
    if (!result?.markdown) throw new Error("The AI provider returned nothing. Your draft is unchanged.");
    setOriginal(text);
    setText(result.markdown);
    setPolished(true);
  });

  const copy = () => act("copy", async () => {
    await navigator.clipboard.writeText(text);
    setStatus("Copied.");
  });

  const save = () => act("save", async () => {
    if (mode === "week") {
      if (saved && !window.confirm(`You already saved the week of ${range.from}. Replace it with this version?`)) return;
      const result = await saveWeekInReview({ from: range.from, markdown: text, polished });
      setSaved({ id: result.id });
      setStatus(config.savedMessage(result));
    } else {
      const result = await saveEndOfDay({ date: range.from, markdown: text });
      setStatus(config.savedMessage(result));
    }
  });

  return (
    <Modal open={open} onClose={busy ? undefined : onClose} size="small" className="review-dialog">
      <Modal.Header>{config.title}</Modal.Header>
      <Modal.Content scrolling>
        <p className="review-intro">{config.intro}</p>
        <div className="review-controls">
          <label>
            {config.dateLabel}
            <input type="date" value={date} max={localToday()} onChange={(e) => setDate(e.target.value)} />
          </label>
          <button type="button" className="mt-button mt-button-primary" onClick={build} disabled={Boolean(busy) || !date}>
            {busy === "build" ? "Building…" : text ? "Rebuild" : "Build"}
          </button>
          {range && mode === "week" ? <span className="review-range">{range.from} to {range.to}{saved ? " · already saved once" : ""}</span> : null}
        </div>
        {notices.length ? <p className="review-notice">{notices.join(" ")}</p> : null}
        {text || range ? (
          <>
            <textarea className="review-text" rows={mode === "week" ? 18 : 12} value={text} onChange={(e) => setText(e.target.value)} aria-label={`${config.title} draft`} />
            <p className="review-hint">
              Plain draft, no AI used. <strong>Polish with AI</strong> sends this text to your AI provider to tidy it.
              {polished ? <> <button type="button" className="mt-link" onClick={() => { setText(original); setPolished(false); }}>Undo polish</button></> : null}
            </p>
          </>
        ) : null}
        {error ? <p className="ww-todo-error" role="alert">{error}</p> : null}
        {status ? <p className="mt-notice" role="status">{status}</p> : null}
      </Modal.Content>
      <Modal.Actions>
        <button type="button" className="mt-button" onClick={onClose} disabled={Boolean(busy)}>Close</button>
        <button type="button" className="mt-button" onClick={polish} disabled={Boolean(busy) || !text.trim()}>{busy === "polish" ? "Polishing…" : "Polish with AI"}</button>
        <button type="button" className="mt-button" onClick={copy} disabled={Boolean(busy) || !text.trim()}>Copy</button>
        <button type="button" className="mt-button mt-button-primary" onClick={save} disabled={Boolean(busy) || !text.trim() || !range}>{busy === "save" ? "Saving…" : config.saveLabel}</button>
      </Modal.Actions>
    </Modal>
  );
};

export default ReviewDraftDialog;
