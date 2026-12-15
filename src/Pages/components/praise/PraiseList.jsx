import React from "react";

const VISIBLE = 10;

const isUrl = (value) => /^https?:\/\//i.test(value);

/** Praise & feedback received, newest first, with type / goal / date filters. */
const PraiseList = ({ entries = [], types = [], goals = [], onEdit, onDelete, yearCount = 0 }) => {
  const [typeId, setTypeId] = React.useState("");
  const [goalId, setGoalId] = React.useState("");
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [showAll, setShowAll] = React.useState(false);

  const filtered = entries.filter((entry) => (!typeId || String(entry.typeId) === typeId)
    && (!goalId || String(entry.goalId || "") === goalId)
    && (!from || entry.receivedDate >= from)
    && (!to || entry.receivedDate <= to));
  const visible = showAll ? filtered : filtered.slice(0, VISIBLE);
  const typeNames = new Map(entries.map((entry) => [String(entry.typeId), entry.typeName]));
  for (const type of types) typeNames.set(String(type.id), type.name);

  return (
    <div className="praise-list">
      <p className="mt-card-meta">{yearCount} logged this year. Sent with 1:1 Prep and PWB Review only when you tick Include My Tracker.</p>
      {entries.length ? (
        <div className="praise-filters">
          <label>Type
            <select value={typeId} onChange={(e) => setTypeId(e.target.value)}>
              <option value="">All</option>
              {[...typeNames].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <label>Goal
            <select value={goalId} onChange={(e) => setGoalId(e.target.value)}>
              <option value="">All</option>
              {goals.map((goal) => <option key={goal.id} value={goal.id}>{goal.title}</option>)}
            </select>
          </label>
          <label>From <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label>To <input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        </div>
      ) : (
        <p className="mt-card-meta">Nothing logged yet. Use “+ Quick log” when someone thanks you, sends feedback or gives you an award.</p>
      )}
      <ul className="praise-items">
        {visible.map((entry) => (
          <li key={entry.id} className="mt-card praise-item">
            <div className="praise-item-head">
              <span className="praise-date">{entry.receivedDate}</span>
              <span className="praise-type">{entry.typeName}</span>
              {entry.fromName ? <span className="praise-from">from {entry.fromName}</span> : null}
              <span className="mt-card-actions">
                <button type="button" className="mt-link" onClick={() => onEdit(entry)}>Edit</button>
                <button type="button" className="mt-link" onClick={() => onDelete(entry)} aria-label={`Delete praise from ${entry.receivedDate}`}>Delete</button>
              </span>
            </div>
            <p className="praise-text">{entry.text}</p>
            {entry.goalTitle || entry.link ? (
              <p className="mt-card-meta">
                {entry.goalTitle ? <>Goal: {entry.goalTitle}</> : null}
                {entry.goalTitle && entry.link ? " · " : null}
                {entry.link ? (isUrl(entry.link)
                  ? <a href={entry.link} target="_blank" rel="noreferrer">Open link</a>
                  : <>Jira: {entry.link}</>) : null}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
      {filtered.length > VISIBLE ? (
        <button type="button" className="mt-link" onClick={() => setShowAll(!showAll)}>
          {showAll ? "Show fewer" : `Show all ${filtered.length}`}
        </button>
      ) : null}
      {entries.length && !filtered.length ? <p className="mt-card-meta">Nothing matches these filters.</p> : null}
    </div>
  );
};

export default PraiseList;
