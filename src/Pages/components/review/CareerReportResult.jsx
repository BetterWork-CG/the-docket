import React from "react";
import { Link } from "react-router-dom";
import { Button } from "semantic-ui-react";
import { fetchArchivedReportById, fetchArchivedReports, updateArchivedReport } from "../../../services/jiraClient";
import { formatTimestamp } from "../../../utils/format";
import "./careerReport.css";
export { parseReportQuestions } from "./reportQuestions.js";

// "Save report" bar and "Your saved reviews" list for the 1:1 Prep / PWB Review reports.
// Every generated report is already kept in Past Reports; Save names it, keeps any edits,
// and marks it Saved so it stands out from drafts.

export const CAREER_ARCHIVE_TYPES = {
  pwb: "work_week_pwb_review",
  one_on_one: "work_week_one_on_one",
};

const PWB_PERIOD_NAMES = { quarterly: "Quarterly", mid_year: "Mid-Year", yearly: "Yearly" };

const today = () => new Date().toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });

export const defaultReportName = ({ reportType, pwbPeriod }) => {
  if (reportType === "pwb") return `${PWB_PERIOD_NAMES[pwbPeriod] || "Quarterly"} PWB Review, ${today()}`;
  if (reportType === "one_on_one") return `1:1 Prep, ${today()}`;
  return `Report, ${today()}`;
};

export const pastReportsHref = (archiveId, combined) =>
  `/reports?open=${encodeURIComponent(archiveId)}${combined ? "&scope=combined-work" : ""}`;

export const ReportSaveBar = ({ report, reportType, pwbPeriod, siteContext, combined, onSaved }) => {
  const archiveId = report?.archiveId;
  const [name, setName] = React.useState("");
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [savedAt, setSavedAt] = React.useState(report?.savedAt || "");
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    setName(report?.savedName || defaultReportName({ reportType, pwbPeriod }));
    setEditing(false);
    setDraft(report?.report || "");
    setSavedAt(report?.savedAt || "");
    setError("");
    // Reset only when a different report is shown.
  }, [archiveId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!report?.report) return null;
  if (!archiveId) {
    return (
      <p className="career-report-save-note">
        This report could not be saved automatically. Use Copy or Download to keep it.
      </p>
    );
  }

  const handleSave = async () => {
    const label = name.trim();
    if (!label) {
      setError("Give the report a name.");
      return;
    }
    const content = editing ? draft.trim() : undefined;
    if (editing && !content) {
      setError("The report is empty.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const item = await updateArchivedReport(archiveId, { label, content, saved: true }, { siteContext });
      const when = item?.meta?.savedAt || new Date().toISOString();
      setSavedAt(when);
      setEditing(false);
      onSaved?.({ ...report, report: item?.content ?? content ?? report.report, label, savedName: label, savedAt: when });
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save the report.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="career-report-save" role="region" aria-label="Save this report">
      <div className="career-report-save-row">
        <label className="career-report-save-label" htmlFor="career-report-name">Report name</label>
        <input
          id="career-report-name"
          className="career-report-save-name"
          value={name}
          maxLength={200}
          onChange={(event) => { setName(event.target.value); setSavedAt(""); }}
        />
        <Button size="small" primary onClick={handleSave} loading={saving} disabled={saving}>
          {savedAt ? "Save again" : "Save report"}
        </Button>
        <Button
          size="small"
          basic
          onClick={() => { setDraft(report.report); setEditing((value) => !value); setSavedAt(""); }}
        >
          {editing ? "Stop editing" : "Edit text"}
        </Button>
      </div>
      {editing ? (
        <textarea
          className="career-report-save-editor"
          aria-label="Edit report text"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          rows={16}
        />
      ) : null}
      <p className="career-report-save-status" role="status">
        {error ? <span className="career-report-save-error">{error}</span>
          : savedAt ? <>✓ Saved as “{name.trim()}” in <Link to={pastReportsHref(archiveId, combined)}>Past Reports</Link>.</>
          : <>A draft copy is kept in <Link to={pastReportsHref(archiveId, combined)}>Past Reports</Link>. Name it and press Save report to keep it as your saved version{editing ? " with your edits" : ""}.</>}
      </p>
    </div>
  );
};

export const SavedReviewsList = ({ reportType, siteContext, combined, refreshKey, onOpen, activeId }) => {
  const archiveType = CAREER_ARCHIVE_TYPES[reportType];
  const [items, setItems] = React.useState([]);
  const [loading, setLoading] = React.useState(false);
  const [openingId, setOpeningId] = React.useState(null);
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    if (!archiveType) return undefined;
    let cancelled = false;
    setLoading(true);
    fetchArchivedReports({ source: "work_week", limit: 200, siteContext })
      .then((all) => {
        if (cancelled) return;
        const matching = (all || []).filter((item) => item.reportType === archiveType);
        // Saved ones first, then the newest drafts.
        matching.sort((a, b) => Number(Boolean(b.meta?.savedByUser)) - Number(Boolean(a.meta?.savedByUser)));
        setItems(matching.slice(0, 8));
        setError("");
      })
      .catch(() => { if (!cancelled) setError("Could not load your saved reports."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [archiveType, siteContext, refreshKey]);

  if (!archiveType) return null;
  const title = reportType === "pwb" ? "Your PWB reviews" : "Your 1:1 Preps";

  const handleOpen = async (item) => {
    setOpeningId(item.id);
    try {
      const full = await fetchArchivedReportById(item.id, { siteContext });
      if (full?.content) {
        onOpen?.({
          report: full.content,
          label: full.label,
          archiveId: full.id,
          savedName: full.meta?.savedByUser ? full.label : undefined,
          savedAt: full.meta?.savedByUser ? full.meta?.savedAt || full.createdAt : undefined,
        });
      }
    } catch {
      setError("Could not open that report.");
    } finally {
      setOpeningId(null);
    }
  };

  return (
    <div className="career-report-saved">
      <div className="career-report-saved-head">
        <strong>{title}</strong>
        <Link to={combined ? "/reports?scope=combined-work" : "/reports"}>All past reports</Link>
      </div>
      {loading && !items.length ? <p className="career-report-saved-empty">Loading…</p> : null}
      {error ? <p className="career-report-saved-empty">{error}</p> : null}
      {!loading && !error && !items.length ? (
        <p className="career-report-saved-empty">None yet. Reports you generate show up here.</p>
      ) : null}
      {items.length ? (
        <ul className="career-report-saved-list">
          {items.map((item) => (
            <li key={item.id} className={item.id === activeId ? "is-active" : undefined}>
              <span className="career-report-saved-name">
                {item.label || "Untitled"}
                {item.meta?.savedByUser ? <span className="career-report-saved-badge">Saved</span> : <span className="career-report-draft-badge">Draft</span>}
              </span>
              <span className="career-report-saved-date">{formatTimestamp(item.createdAt)}</span>
              <Button size="mini" basic onClick={() => handleOpen(item)} loading={openingId === item.id} disabled={openingId === item.id}>
                {item.id === activeId ? "Showing" : "Open"}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
};

// ── "Questions for you": the AI's follow-up questions at the end of a 1:1 Prep / PWB Review ──

export const ReportQuestions = ({ questions, disabled, onRevise }) => {
  const [answers, setAnswers] = React.useState({});
  React.useEffect(() => { setAnswers({}); }, [questions.join("\n")]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!questions.length) return null;
  const answered = questions
    .map((question, index) => ({ question, answer: String(answers[index] || "").trim() }))
    .filter((item) => item.answer);

  return (
    <div className="career-report-questions" role="region" aria-label="Questions from the report">
      <strong>The draft has {questions.length === 1 ? "a question" : `${questions.length} questions`} for you</strong>
      <p className="career-report-questions-hint">Answer any you can, then revise. Your answers are used as your own words; skip any that don't apply.</p>
      {questions.map((question, index) => (
        <label key={question} className="career-report-question">
          <span>{index + 1}. {question}</span>
          <textarea
            rows={2}
            maxLength={800}
            value={answers[index] || ""}
            onChange={(event) => setAnswers((prev) => ({ ...prev, [index]: event.target.value }))}
          />
        </label>
      ))}
      <Button size="small" primary disabled={disabled || !answered.length} onClick={() => onRevise?.(answered)}>
        Revise with my answers
      </Button>
    </div>
  );
};

// ── "Anything else to add or point out?" after a 1:1 Prep / PWB Review draft ──
export const ReportAddNotes = ({ reportType, earlierNotes = [], disabled, onRevise }) => {
  const [note, setNote] = React.useState("");
  const trimmed = note.trim();
  return (
    <div className="career-report-add" role="region" aria-label="Add to the report">
      <label htmlFor="career-report-add-text" className="career-report-add-label">
        Anything else you want to add or point out?
      </label>
      <p className="career-report-questions-hint">
        Context the data can't show: impact, who you helped, a tough call you made, something it got wrong or left out.
        It is used as your own words when the {reportType === "pwb" ? "review" : "prep"} is revised.
      </p>
      <textarea
        id="career-report-add-text"
        rows={3}
        maxLength={1500}
        value={note}
        placeholder="For example: The saved filters (DEMO-110) came from a customer escalation I took on; support tickets about lost filters stopped after it shipped."
        onChange={(event) => setNote(event.target.value)}
      />
      {earlierNotes.length ? (
        <p className="career-report-questions-hint">Already added and kept in the next revision: {earlierNotes.length} note{earlierNotes.length === 1 ? "" : "s"}.</p>
      ) : null}
      <Button size="small" primary disabled={disabled || !trimmed} onClick={() => { onRevise?.(trimmed); setNote(""); }}>
        Revise with this
      </Button>
    </div>
  );
};
