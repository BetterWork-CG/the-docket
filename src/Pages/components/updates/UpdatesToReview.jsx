import React from "react";
import { FiEdit3 } from "react-icons/fi";
import { Modal } from "semantic-ui-react";
import {
  dismissTaskUpdate,
  draftTaskUpdate,
  editTaskUpdate,
  fetchTaskUpdates,
  postTaskUpdate,
} from "../../../services/jiraClient";
import "../../myTracker.css";
import "./updates.css";

// SQLite CURRENT_TIMESTAMP is UTC without a zone marker.
const localTime = (value) => {
  const date = new Date(`${String(value || "").replace(" ", "T")}Z`);
  return Number.isNaN(date.getTime()) ? String(value || "") : date.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
};

const sourceLabel = (update) => (update.source === "mcp"
  ? `From ${update.sourceLabel || "an AI tool"}`
  : "Drafted from pasted text");

// One shared list of pending updates for every row button, loaded once and refreshed
// every minute so updates queued by an AI tool show up while the page is open.
const store = { items: [], error: "", listeners: new Set(), timer: null, loaded: false };
const emit = () => store.listeners.forEach((listener) => listener());
export const reloadTaskUpdates = async () => {
  try {
    store.items = await fetchTaskUpdates();
    store.error = "";
  } catch (loadError) {
    store.error = loadError.message;
  }
  store.loaded = true;
  emit();
};
const subscribe = (listener) => {
  store.listeners.add(listener);
  if (!store.timer) {
    void reloadTaskUpdates();
    store.timer = window.setInterval(() => { void reloadTaskUpdates(); }, 60_000);
  }
  return () => {
    store.listeners.delete(listener);
    if (!store.listeners.size && store.timer) {
      window.clearInterval(store.timer);
      store.timer = null;
    }
  };
};
let snapshot = { items: store.items, error: store.error };
const getSnapshot = () => {
  if (snapshot.items !== store.items || snapshot.error !== store.error) snapshot = { items: store.items, error: store.error };
  return snapshot;
};
// getSnapshot doubles as the server snapshot so server rendering (and the table tests) work.
const useTaskUpdates = () => React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
const sameKey = (a, b) => String(a || "").trim().toUpperCase() === String(b || "").trim().toUpperCase();

const UpdateCard = ({ update, onChanged }) => {
  const [text, setText] = React.useState(update.draftText);
  const [busy, setBusy] = React.useState("");
  const [error, setError] = React.useState("");
  const dirty = text.trim() !== update.draftText.trim();

  const act = async (label, action) => {
    setBusy(label);
    setError("");
    try {
      await action();
      onChanged();
    } catch (actionError) {
      setError(actionError.message);
    } finally {
      setBusy("");
    }
  };

  return (
    <li className="mt-card updates-item">
      <div className="updates-item-head">
        <strong>{update.issueKey}</strong>
        <span className="updates-source">{sourceLabel(update)}</span>
        <span className="updates-date">{localTime(update.createdAt)}</span>
      </div>
      <textarea className="updates-text" rows={Math.min(12, Math.max(4, text.split("\n").length + 1))} value={text} onChange={(e) => setText(e.target.value)} aria-label={`Update for ${update.issueKey}`} />
      {error ? <p className="ww-todo-error" role="alert">{error}</p> : null}
      <div className="updates-actions">
        <button
          type="button"
          className="mt-button mt-button-primary"
          disabled={Boolean(busy) || !text.trim()}
          onClick={() => {
            if (!window.confirm(`Post this update as a comment on ${update.issueKey}?`)) return;
            void act("post", () => postTaskUpdate(update.id, text));
          }}
        >
          {busy === "post" ? "Posting…" : "Post to Jira"}
        </button>
        <button type="button" className="mt-button" disabled={Boolean(busy) || !dirty} onClick={() => act("save", () => editTaskUpdate(update.id, text))}>
          {busy === "save" ? "Saving…" : "Save edits"}
        </button>
        <button type="button" className="mt-link" disabled={Boolean(busy)} onClick={() => act("dismiss", () => dismissTaskUpdate(update.id))}>Dismiss</button>
      </div>
    </li>
  );
};

/** Draft and review Jira updates for one issue. Posting always needs a click and a confirm. */
export const TaskUpdatesDialog = ({ issueKey, summary = "", open, onClose }) => {
  const { items } = useTaskUpdates();
  const pending = items.filter((update) => sameKey(update.issueKey, issueKey));
  const [pasted, setPasted] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    if (open) { setError(""); setBusy(false); }
  }, [open]);

  const draft = async () => {
    setBusy(true);
    setError("");
    try {
      await draftTaskUpdate({ issueKey, pasted });
      setPasted("");
      await reloadTaskUpdates();
    } catch (draftError) {
      setError(draftError.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={busy ? undefined : onClose} size="small" className="updates-dialog">
      <Modal.Header>Jira update for {issueKey}{summary ? <span className="updates-dialog-summary">{summary}</span> : null}</Modal.Header>
      <Modal.Content scrolling>
        {pending.length ? (
          <>
            <p className="updates-section-label">Waiting for your review ({pending.length})</p>
            <ul className="updates-list">
              {pending.map((update) => <UpdateCard key={`${update.id}-${update.updatedAt}`} update={update} onChanged={reloadTaskUpdates} />)}
            </ul>
          </>
        ) : null}
        <p className="updates-section-label">{pending.length ? "Draft another update" : "Draft an update"}</p>
        <p className="updates-hint">
          Paste what you did: a list of commits, a pull or merge request description, your notes, or a summary from an AI coding assistant.
          The Docket drafts a short comment for {issueKey} for you to review here. Nothing is posted until you click Post to Jira.
          Obvious secrets such as tokens and passwords are removed before the text is sent to your AI provider.
        </p>
        <label className="updates-field">
          What you did
          <textarea rows={8} maxLength={20000} value={pasted} placeholder={"git log --oneline, a PR/MR description, or a chat summary"} onChange={(e) => setPasted(e.target.value)} />
        </label>
        {error ? <p className="ww-todo-error" role="alert">{error}</p> : null}
      </Modal.Content>
      <Modal.Actions>
        <button type="button" className="mt-button" onClick={onClose} disabled={busy}>Close</button>
        <button type="button" className="mt-button mt-button-primary" onClick={draft} disabled={busy || !pasted.trim()}>
          {busy ? "Drafting…" : "Draft update"}
        </button>
      </Modal.Actions>
    </Modal>
  );
};

/** Results table row button: "Draft update", or "Review updates (N)" when some are waiting. */
export const TaskUpdateRowButton = ({ issueKey, summary, className = "ww-save-btn", compact = false }) => {
  const { items } = useTaskUpdates();
  const [open, setOpen] = React.useState(false);
  const count = items.filter((update) => sameKey(update.issueKey, issueKey)).length;
  if (compact && !count) return null;
  const label = count ? `${count} update${count === 1 ? "" : "s"} to review` : "Draft update";
  return (
    <>
      <button
        type="button"
        className={`${compact ? "ww-updates-badge" : className}${count ? " has-pending" : ""}`}
        title={count ? `Review the Jira updates waiting for ${issueKey}` : `Draft a Jira comment for ${issueKey} from your commits, PR notes or an AI chat summary`}
        aria-label={`${label} for ${issueKey}`}
        onClick={() => setOpen(true)}
      >
        {compact ? <><FiEdit3 aria-hidden="true" /> {count}</> : label}
      </button>
      {open ? <TaskUpdatesDialog issueKey={issueKey} summary={summary} open={open} onClose={() => setOpen(false)} /> : null}
    </>
  );
};

/**
 * Pending updates for issues that may not be in the loaded results (for example, queued by an
 * AI tool). Hidden when nothing is waiting.
 */
export const PendingTaskUpdatesStrip = () => {
  const { items, error } = useTaskUpdates();
  const [openKey, setOpenKey] = React.useState("");
  const keys = [...new Set(items.map((update) => String(update.issueKey || "").toUpperCase()).filter(Boolean))];
  if (!keys.length && !error) return null;
  return (
    <div className="ww-updates-strip" role="status">
      <FiEdit3 aria-hidden="true" />
      {error ? <span className="ww-todo-error">Couldn't load Jira updates: {error}</span> : (
        <>
          <span className="ww-updates-strip-label">Jira updates to review:</span>
          {keys.map((key) => {
            const count = items.filter((update) => sameKey(update.issueKey, key)).length;
            return (
              <button key={key} type="button" className="ww-updates-strip-chip" onClick={() => setOpenKey(key)}>
                {key}{count > 1 ? ` (${count})` : ""}
              </button>
            );
          })}
        </>
      )}
      {openKey ? <TaskUpdatesDialog issueKey={openKey} open onClose={() => setOpenKey("")} /> : null}
    </div>
  );
};
