import React from "react";
import CategoryForm from "./CategoryForm";
import { formatAmount, goalLabel, progressLabel, progressPercent, statusLabel, statusTone } from "../../../utils/trackerView";

const VISIBLE_ENTRIES = 10;

const EntryRow = ({ entry, unit, onUpdate, onDelete }) => {
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(entry);
  const [error, setError] = React.useState("");
  const save = async () => {
    try {
      await onUpdate(entry.id, { entryDate: draft.entryDate, amount: Number(draft.amount), note: draft.note });
      setEditing(false);
      setError("");
    } catch (saveError) {
      setError(saveError.message);
    }
  };
  if (!editing) {
    return (
      <li className="mt-entry">
        <span className="mt-entry-date">{entry.entryDate}</span>
        <span className="mt-entry-amount">{formatAmount(entry.amount)} {unit}</span>
        <span className="mt-entry-note">{entry.note}</span>
        <span className="mt-entry-actions">
          <button type="button" className="mt-link" onClick={() => { setDraft(entry); setEditing(true); }}>Edit</button>
          <button type="button" className="mt-link" onClick={() => onDelete(entry.id)} aria-label={`Delete entry from ${entry.entryDate}`}>Delete</button>
        </span>
      </li>
    );
  }
  return (
    <li className="mt-entry mt-entry-editing">
      <input type="date" value={draft.entryDate} onChange={(e) => setDraft({ ...draft, entryDate: e.target.value })} aria-label="Entry date" />
      <input type="number" min="0" step="0.25" value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value })} aria-label="Amount" />
      <input type="text" value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} aria-label="Note" maxLength={1000} />
      <span className="mt-entry-actions">
        <button type="button" className="mt-link" onClick={save}>Save</button>
        <button type="button" className="mt-link" onClick={() => { setEditing(false); setError(""); }}>Cancel</button>
      </span>
      {error ? <p className="ww-todo-error" role="alert">{error}</p> : null}
    </li>
  );
};

// One tracked item: progress toward its goal and the entries behind it.
const CategoryCard = ({ row, entries, onSaveCategory, onArchive, onRestore, onUpdateEntry, onDeleteEntry }) => {
  const { category } = row;
  const [editing, setEditing] = React.useState(false);
  const [showAll, setShowAll] = React.useState(false);
  const tone = statusTone(row.status);
  const percent = progressPercent(row);
  const expectedPercent = row.hasGoal && row.goalAmount ? Math.min(100, Math.round((row.expected / row.goalAmount) * 100)) : 0;
  const visible = showAll ? entries : entries.slice(0, VISIBLE_ENTRIES);

  if (editing) {
    return (
      <section className="mt-card">
        <h3 className="mt-card-title">Edit {category.name}</h3>
        <CategoryForm
          category={category}
          onSave={async (values) => { await onSaveCategory(category.id, values); setEditing(false); }}
          onCancel={() => setEditing(false)}
        />
      </section>
    );
  }

  return (
    <section className={`mt-card${category.archived ? " mt-card-archived" : ""}`} aria-label={category.name}>
      <header className="mt-card-header">
        <h3 className="mt-card-title">{category.name}{category.archived ? " (archived)" : ""}</h3>
        <div className="mt-card-actions">
          <button type="button" className="mt-link" onClick={() => setEditing(true)}>Edit</button>
          {category.archived
            ? <button type="button" className="mt-link" onClick={() => onRestore(category.id)}>Restore</button>
            : <button type="button" className="mt-link" onClick={() => onArchive(category)}>Archive</button>}
        </div>
      </header>
      <p className="mt-card-progress">
        <strong>{progressLabel(row)}</strong>
        {row.hasGoal ? <span className={`mt-status mt-status-${tone}`}>{statusLabel(row)}</span> : null}
      </p>
      {row.hasGoal ? (
        <>
          <div className="mt-bar" role="img" aria-label={`${percent}% of goal`}>
            <div className={`mt-bar-fill mt-bar-${tone}`} style={{ width: `${percent}%` }} />
            {row.periodState === "active" ? <div className="mt-bar-pace" style={{ left: `${expectedPercent}%` }} title="Where an even pace would be today" /> : null}
          </div>
          <p className="mt-card-meta">Goal: {goalLabel(row)}</p>
          {row.periodState === "ended" ? (
            <p className="mt-card-ended">This goal period has ended. <button type="button" className="mt-link" onClick={() => setEditing(true)}>Set the next period</button></p>
          ) : null}
        </>
      ) : (
        <p className="mt-card-meta">No goal set. {formatAmount(row.allTimeTotal)} {category.unit} in total.</p>
      )}
      {entries.length ? (
        <ul className="mt-entries">
          {visible.map((entry) => (
            <EntryRow key={entry.id} entry={entry} unit={category.unit} onUpdate={onUpdateEntry} onDelete={onDeleteEntry} />
          ))}
        </ul>
      ) : <p className="mt-card-meta">No entries yet.</p>}
      {entries.length > VISIBLE_ENTRIES ? (
        <button type="button" className="mt-link" onClick={() => setShowAll((v) => !v)}>
          {showAll ? "Show fewer" : `Show all ${entries.length} entries`}
        </button>
      ) : null}
    </section>
  );
};

export default CategoryCard;
