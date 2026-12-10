import React from "react";
import { FiEdit3 } from "react-icons/fi";
import { Modal } from "semantic-ui-react";
import CollapsibleSection from "../../../Components/CollapsibleSection";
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

const DraftDialog = ({ open, onClose, onDrafted }) => {
  const [issueKey, setIssueKey] = React.useState("");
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
      setIssueKey("");
      setPasted("");
      onDrafted();
      onClose();
    } catch (draftError) {
      setError(draftError.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={busy ? undefined : onClose} size="small" className="updates-dialog">
      <Modal.Header>Draft a Jira update</Modal.Header>
      <Modal.Content>
        <p className="updates-hint">
          Paste what you did: a list of commits, a pull or merge request description, your notes, or a summary from an AI coding assistant.
          The Docket drafts a short update for the issue and adds it to <strong>Updates to review</strong>. Nothing is posted until you click Post.
          Obvious secrets such as tokens and passwords are removed before the text is sent to your AI provider.
        </p>
        <label className="updates-field">
          Issue key
          <input type="text" value={issueKey} placeholder="ABC-123" onChange={(e) => setIssueKey(e.target.value)} />
        </label>
        <label className="updates-field">
          What you did
          <textarea rows={10} maxLength={20000} value={pasted} placeholder={"git log --oneline, a PR/MR description, or a chat summary"} onChange={(e) => setPasted(e.target.value)} />
        </label>
        {error ? <p className="ww-todo-error" role="alert">{error}</p> : null}
      </Modal.Content>
      <Modal.Actions>
        <button type="button" className="mt-button" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="button" className="mt-button mt-button-primary" onClick={draft} disabled={busy || !issueKey.trim() || !pasted.trim()}>
          {busy ? "Drafting…" : "Draft update"}
        </button>
      </Modal.Actions>
    </Modal>
  );
};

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

/** Task Management: drafted Jira updates waiting for the user's review. Posting always needs a click. */
const UpdatesToReview = () => {
  const [items, setItems] = React.useState([]);
  const [error, setError] = React.useState("");
  const [drafting, setDrafting] = React.useState(false);

  const load = React.useCallback(async () => {
    try {
      setItems(await fetchTaskUpdates());
      setError("");
    } catch (loadError) {
      setError(loadError.message);
    }
  }, []);
  React.useEffect(() => {
    void load();
    // Updates queued by an AI tool arrive while the page is open.
    const timer = window.setInterval(() => { void load(); }, 60_000);
    return () => window.clearInterval(timer);
  }, [load]);

  return (
    <CollapsibleSection icon={<FiEdit3 />} title={`Updates to review${items.length ? ` (${items.length})` : ""}`} storageKey="ww-updates-to-review-open" defaultOpen>
      <div className="updates-panel">
        <div className="mt-toolbar">
          <button type="button" className="mt-button mt-button-primary" onClick={() => setDrafting(true)}>+ Draft an update</button>
          <span className="updates-hint">Turn your commits, PR notes or an AI chat summary into a Jira comment. You review every update before it's posted.</span>
        </div>
        {error ? <p className="ww-todo-error" role="alert">{error}</p> : null}
        {!items.length && !error ? <p className="updates-hint">Nothing waiting for review.</p> : null}
        <ul className="updates-list">
          {items.map((update) => <UpdateCard key={`${update.id}-${update.updatedAt}`} update={update} onChanged={load} />)}
        </ul>
      </div>
      <DraftDialog open={drafting} onClose={() => setDrafting(false)} onDrafted={load} />
    </CollapsibleSection>
  );
};

export default UpdatesToReview;
