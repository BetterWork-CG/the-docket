import React from "react";
import { Modal } from "semantic-ui-react";
import {
  createGoal,
  deleteGoal,
  fetchGoals,
  fetchProfile,
  fetchTrackerCategories,
  saveProfile,
  updateGoal,
} from "../../../services/jiraClient";
import { localToday } from "../../../utils/trackerView";
import "../../myTracker.css";
import "./goals.css";

export const GOAL_CATEGORIES = ["Delivery", "Growth", "Leadership", "Teamwork", "Customer", "Quality", "Other"];

const PROFILE_PROMPTS = [
  { key: "role", label: "Role", placeholder: "For example: Software engineer, Project manager", max: 120 },
  { key: "level", label: "Level (optional)", placeholder: "For example: II, Senior, Lead", max: 60 },
  { key: "team", label: "Team", placeholder: "Which team or program you're on", max: 120 },
  { key: "focus", label: "What do you work on?", placeholder: "Two or three lines on your main areas, such as automation, a platform, a customer program…", max: 1000, multiline: true },
  { key: "growingToward", label: "What are you growing toward?", placeholder: "For example: ready for senior by next review, leading a team, a new skill area…", max: 1000, multiline: true },
];

const emptyProfile = () => Object.fromEntries(PROFILE_PROMPTS.map((field) => [field.key, ""]));

const yearPeriod = () => {
  const year = localToday().slice(0, 4);
  return { periodStart: `${year}-01-01`, periodEnd: `${year}-12-31` };
};

const blankGoal = (title = "") => ({
  key: `new-${Math.random().toString(36).slice(2)}`,
  id: null,
  title,
  criteria: "",
  category: "",
  ...yearPeriod(),
  trackerIds: [],
  jiraKeys: "",
  removed: false,
});

const toDraft = (goal) => ({
  key: `goal-${goal.id}`,
  id: goal.id,
  title: goal.title,
  criteria: goal.criteria,
  category: goal.category,
  periodStart: goal.periodStart,
  periodEnd: goal.periodEnd,
  trackerIds: goal.links.filter((link) => link.type === "tracker_category").map((link) => Number(link.ref)),
  jiraKeys: goal.links.filter((link) => link.type === "jira_issue").map((link) => link.ref).join(", "),
  removed: false,
});

const toPayload = (draft) => ({
  title: draft.title.trim(),
  criteria: draft.criteria.trim(),
  category: draft.category,
  periodStart: draft.periodStart || null,
  periodEnd: draft.periodEnd || null,
  links: [
    ...draft.trackerIds.map((id) => ({ type: "tracker_category", ref: id })),
    ...draft.jiraKeys.split(/[\s,;]+/).map((key) => key.trim()).filter(Boolean).map((key) => ({ type: "jira_issue", ref: key })),
  ],
});

/** Splits old free-text goals into one goal per non-empty line (bullets stripped). */
export const goalsFromText = (text) => String(text || "")
  .split(/\r?\n/)
  .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim())
  .filter(Boolean)
  .slice(0, 20);

/**
 * Guided editor for "About me" and goals with success criteria. Used from My Tracker
 * and from the 1:1 Prep / PWB Review report panel; both read the same saved goals.
 */
const GoalsEditor = ({ open, onClose, onSaved, importText = "" }) => {
  const [profile, setProfile] = React.useState(emptyProfile);
  const [drafts, setDrafts] = React.useState([]);
  const [trackerItems, setTrackerItems] = React.useState([]);
  const [loading, setLoading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState("");
  const [imported, setImported] = React.useState(false);

  React.useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    setLoading(true);
    setError("");
    setImported(false);
    Promise.all([fetchProfile(), fetchGoals(), fetchTrackerCategories()])
      .then(([savedProfile, goals, categories]) => {
        if (cancelled) return;
        setProfile({ ...emptyProfile(), ...(savedProfile || {}) });
        setDrafts(goals.length ? goals.map(toDraft) : [blankGoal()]);
        setTrackerItems(categories);
      })
      .catch((loadError) => { if (!cancelled) setError(`Your goals could not be loaded. ${loadError.message}`); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [open]);

  const visible = drafts.filter((draft) => !draft.removed);
  const hasOnlyBlank = visible.length === 1 && !visible[0].id && !visible[0].title.trim();
  const importable = goalsFromText(importText);

  const change = (key, patch) => setDrafts((prev) => prev.map((draft) => (draft.key === key ? { ...draft, ...patch } : draft)));
  const toggleTracker = (key, id) => setDrafts((prev) => prev.map((draft) => {
    if (draft.key !== key) return draft;
    const has = draft.trackerIds.includes(id);
    return { ...draft, trackerIds: has ? draft.trackerIds.filter((value) => value !== id) : [...draft.trackerIds, id] };
  }));
  const remove = (key) => setDrafts((prev) => prev
    .map((draft) => (draft.key === key ? { ...draft, removed: true } : draft))
    .filter((draft) => draft.id || !draft.removed));
  const importGoals = () => {
    setImported(true);
    setDrafts((prev) => [
      ...prev.filter((draft) => draft.id || draft.title.trim()),
      ...importable.map((title) => blankGoal(title)),
    ]);
  };

  const save = async () => {
    const live = drafts.filter((draft) => !draft.removed && (draft.id || draft.title.trim() || draft.criteria.trim()));
    const missing = live.find((draft) => !draft.title.trim());
    if (missing) { setError("Every goal needs a short description. Remove the empty one or fill it in."); return; }
    const badPeriod = live.find((draft) => draft.periodStart && draft.periodEnd && draft.periodStart > draft.periodEnd);
    if (badPeriod) { setError(`"${badPeriod.title}": the start date must be on or before the end date.`); return; }
    setSaving(true);
    setError("");
    try {
      await saveProfile(profile);
      for (const draft of drafts) {
        if (draft.removed && draft.id) await deleteGoal(draft.id);
      }
      for (const draft of live) {
        if (draft.id) await updateGoal(draft.id, toPayload(draft));
        else await createGoal(toPayload(draft));
      }
      onSaved?.({ imported });
      onClose();
    } catch (saveError) {
      setError(saveError.message);
      // Reload so goals that did save are not created twice on the next attempt.
      try {
        const goals = await fetchGoals();
        setDrafts((prev) => {
          const unsaved = prev.filter((draft) => !draft.id && !draft.removed
            && !goals.some((goal) => goal.title === draft.title.trim()));
          return [...goals.map(toDraft), ...unsaved];
        });
      } catch { /* keep the current drafts */ }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={saving ? undefined : onClose} size="small" className="goals-editor-modal">
      <Modal.Header>Edit my goals</Modal.Header>
      <Modal.Content scrolling>
        {loading ? <p role="status">Loading…</p> : (
          <>
            <section className="goals-step">
              <h3 className="goals-step-title">1. About you</h3>
              <p className="goals-hint">A few words so your 1:1 Prep and PWB Review drafts fit your role and where you're headed. Saved only on this computer, and sent to your AI provider with those reports.</p>
              <div className="goals-profile-grid">
                {PROFILE_PROMPTS.map((field) => (
                  <label key={field.key} className={field.multiline ? "goals-wide" : ""}>
                    {field.label}
                    {field.multiline ? (
                      <textarea rows={2} maxLength={field.max} placeholder={field.placeholder} value={profile[field.key]} onChange={(e) => setProfile({ ...profile, [field.key]: e.target.value })} />
                    ) : (
                      <input type="text" maxLength={field.max} placeholder={field.placeholder} value={profile[field.key]} onChange={(e) => setProfile({ ...profile, [field.key]: e.target.value })} />
                    )}
                  </label>
                ))}
              </div>
            </section>

            <section className="goals-step">
              <h3 className="goals-step-title">2. Your goals</h3>
              <p className="goals-hint">
                Add the goals you'll be reviewed on, usually the ones in your PWB. For each, say how you'll know it's met.
                Good criteria are things someone could check, such as "runbooks for all 5 services published" or "40 training hours by December".
              </p>
              {importable.length && hasOnlyBlank ? (
                <p className="goals-import">
                  You typed goals in the report panel before.{" "}
                  <button type="button" className="mt-link" onClick={importGoals}>Use them as a starting point ({importable.length})</button>
                  {" "}When you save, that box is cleared so the goals aren't sent twice.
                </p>
              ) : null}
              {visible.map((draft, index) => (
                <fieldset key={draft.key} className="goals-goal">
                  <legend>Goal {index + 1}</legend>
                  <label className="goals-wide">
                    Goal
                    <input type="text" maxLength={200} placeholder="For example: Lead the move of our build pipeline to the new platform" value={draft.title} onChange={(e) => change(draft.key, { title: e.target.value })} />
                  </label>
                  <label className="goals-wide">
                    How will you know it's met? (one per line)
                    <textarea rows={3} maxLength={2000} placeholder={"All services moved by Q3\nRunbook published and reviewed by the team"} value={draft.criteria} onChange={(e) => change(draft.key, { criteria: e.target.value })} />
                  </label>
                  <div className="goals-row">
                    <label>
                      Type
                      <select value={GOAL_CATEGORIES.includes(draft.category) || !draft.category ? draft.category : "Other"} onChange={(e) => change(draft.key, { category: e.target.value })}>
                        <option value="">(none)</option>
                        {GOAL_CATEGORIES.map((name) => <option key={name} value={name}>{name}</option>)}
                      </select>
                    </label>
                    <label>From <input type="date" value={draft.periodStart} onChange={(e) => change(draft.key, { periodStart: e.target.value })} /></label>
                    <label>To <input type="date" value={draft.periodEnd} onChange={(e) => change(draft.key, { periodEnd: e.target.value })} /></label>
                  </div>
                  <label className="goals-wide">
                    Related Jira issues or epics (optional)
                    <input type="text" placeholder="ABC-123, ABC-456" value={draft.jiraKeys} onChange={(e) => change(draft.key, { jiraKeys: e.target.value })} />
                  </label>
                  {trackerItems.length ? (
                    <div className="goals-tracker-links">
                      <span>Counts toward it (from My Tracker):</span>
                      {trackerItems.filter((item) => !item.archived || draft.trackerIds.includes(item.id)).map((item) => (
                        <label key={item.id}>
                          <input type="checkbox" checked={draft.trackerIds.includes(item.id)} onChange={() => toggleTracker(draft.key, item.id)} />
                          {item.name}
                        </label>
                      ))}
                    </div>
                  ) : null}
                  <button type="button" className="mt-link goals-remove" onClick={() => remove(draft.key)}>Remove this goal</button>
                </fieldset>
              ))}
              <button type="button" className="mt-button" onClick={() => setDrafts((prev) => [...prev, blankGoal()])}>+ Add a goal</button>
            </section>
          </>
        )}
        {error ? <p className="ww-todo-error" role="alert">{error}</p> : null}
      </Modal.Content>
      <Modal.Actions>
        <button type="button" className="mt-button" onClick={onClose} disabled={saving}>Cancel</button>
        <button type="button" className="mt-button mt-button-primary" onClick={save} disabled={saving || loading}>{saving ? "Saving…" : "Save"}</button>
      </Modal.Actions>
    </Modal>
  );
};

export default GoalsEditor;
