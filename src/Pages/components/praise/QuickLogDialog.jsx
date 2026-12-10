import React from "react";
import { Modal } from "semantic-ui-react";
import { createPraise, createPraiseType, updatePraise } from "../../../services/jiraClient";
import { localToday } from "../../../utils/trackerView";
import "../../myTracker.css";
import "./praise.css";

const NEW_TYPE = "__new__";

const emptyDraft = (types) => ({
  receivedDate: localToday(),
  typeId: String(types[0]?.id || ""),
  fromName: "",
  text: "",
  link: "",
  goalId: "",
});

/**
 * "+ Quick log": record praise or feedback received, with the date it was received.
 * Pass `entry` to edit an existing one.
 */
const QuickLogDialog = ({ open, onClose, onSaved, types = [], goals = [], entry = null, onTypesChanged }) => {
  const [draft, setDraft] = React.useState(() => emptyDraft(types));
  const [newType, setNewType] = React.useState("");
  const [addingType, setAddingType] = React.useState(false);
  const [error, setError] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setError("");
    setAddingType(false);
    setNewType("");
    setDraft(entry ? {
      receivedDate: entry.receivedDate,
      typeId: String(entry.typeId),
      fromName: entry.fromName,
      text: entry.text,
      link: entry.link,
      goalId: entry.goalId ? String(entry.goalId) : "",
    } : emptyDraft(types));
    // Only reset when the dialog opens or switches entry, not when the type list refreshes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, entry]);

  const typeOptions = entry && !types.some((type) => type.id === entry.typeId)
    ? [...types, { id: entry.typeId, name: entry.typeName }]
    : types;

  const save = async (event) => {
    event?.preventDefault();
    if (!draft.receivedDate) { setError("Add the date you received it."); return; }
    if (!draft.text.trim()) { setError("Add what was said, or a short summary."); return; }
    setSaving(true);
    setError("");
    try {
      let typeId = Number(draft.typeId);
      if (addingType) {
        if (!newType.trim()) throw new Error("Name the new type, or pick an existing one.");
        const created = await createPraiseType({ name: newType.trim() });
        typeId = created.id;
        onTypesChanged?.();
      }
      const payload = {
        receivedDate: draft.receivedDate,
        typeId,
        fromName: draft.fromName,
        text: draft.text,
        link: draft.link,
        goalId: draft.goalId ? Number(draft.goalId) : null,
      };
      if (entry) await updatePraise(entry.id, payload);
      else await createPraise(payload);
      onSaved?.();
      onClose();
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={saving ? undefined : onClose} size="tiny" className="praise-dialog">
      <Modal.Header>{entry ? "Edit praise or feedback" : "Quick log: praise or feedback"}</Modal.Header>
      <Modal.Content>
        <form className="praise-form" onSubmit={save}>
          <div className="praise-row">
            <label>
              Type
              <select
                value={addingType ? NEW_TYPE : draft.typeId}
                onChange={(e) => {
                  if (e.target.value === NEW_TYPE) setAddingType(true);
                  else { setAddingType(false); setDraft({ ...draft, typeId: e.target.value }); }
                }}
              >
                {typeOptions.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}
                <option value={NEW_TYPE}>+ New type…</option>
              </select>
            </label>
            <label>
              Date received
              <input type="date" required value={draft.receivedDate} onChange={(e) => setDraft({ ...draft, receivedDate: e.target.value })} />
            </label>
          </div>
          {addingType ? (
            <label>
              New type name
              <input type="text" maxLength={60} autoFocus placeholder="For example: your company's award name" value={newType} onChange={(e) => setNewType(e.target.value)} />
            </label>
          ) : null}
          <label>
            From (optional)
            <input type="text" maxLength={120} placeholder="Name, role or team" value={draft.fromName} onChange={(e) => setDraft({ ...draft, fromName: e.target.value })} />
          </label>
          <label>
            What was said
            <textarea rows={4} maxLength={4000} placeholder="Paste the message, or summarize it in a sentence or two" value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} />
          </label>
          <label>
            Link (optional)
            <input type="text" maxLength={1000} placeholder="https://… or a Jira key such as ABC-123" value={draft.link} onChange={(e) => setDraft({ ...draft, link: e.target.value })} />
          </label>
          <label>
            Goal it supports (optional)
            <select value={draft.goalId} onChange={(e) => setDraft({ ...draft, goalId: e.target.value })}>
              <option value="">(none)</option>
              {goals.map((goal) => <option key={goal.id} value={goal.id}>{goal.title}</option>)}
            </select>
          </label>
          {error ? <p className="ww-todo-error" role="alert">{error}</p> : null}
          <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
        </form>
      </Modal.Content>
      <Modal.Actions>
        <button type="button" className="mt-button" onClick={onClose} disabled={saving}>Cancel</button>
        <button type="button" className="mt-button mt-button-primary" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save"}</button>
      </Modal.Actions>
    </Modal>
  );
};

export default QuickLogDialog;
