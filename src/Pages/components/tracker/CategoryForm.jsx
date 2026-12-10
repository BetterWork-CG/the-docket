import React from "react";

const yearBounds = () => {
  const year = new Date().getFullYear();
  return { periodStart: `${year}-01-01`, periodEnd: `${year}-12-31` };
};

const toForm = (category) => ({
  name: category?.name || "",
  unit: category?.unit || "hours",
  goalType: category?.goalType || "none",
  goalAmount: category?.goalAmount ?? "",
  periodStart: category?.periodStart || yearBounds().periodStart,
  periodEnd: category?.periodEnd || yearBounds().periodEnd,
});

// Add or edit a tracked item: name, unit and an optional goal over a period.
const CategoryForm = ({ category = null, onSave, onCancel }) => {
  const [form, setForm] = React.useState(() => toForm(category));
  const [error, setError] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const set = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }));
  const hasGoal = form.goalType !== "none";

  const submit = async (event) => {
    event.preventDefault();
    if (!form.name.trim()) { setError("Give it a name."); return; }
    // A goal type may be saved without an amount yet; it shows totals until an amount is set.
    const hasAmount = String(form.goalAmount ?? "").trim() !== "";
    if (hasGoal && hasAmount && !(Number(form.goalAmount) > 0)) { setError("Enter a goal amount greater than 0."); return; }
    if (hasGoal && hasAmount && (!form.periodStart || !form.periodEnd || form.periodStart > form.periodEnd)) {
      setError("Choose a goal period whose start is on or before its end."); return;
    }
    setSaving(true);
    setError("");
    try {
      await onSave({
        name: form.name.trim(),
        unit: form.unit.trim() || "hours",
        goalType: form.goalType,
        goalAmount: hasGoal && hasAmount ? Number(form.goalAmount) : null,
        periodStart: hasGoal ? form.periodStart : null,
        periodEnd: hasGoal ? form.periodEnd : null,
      });
    } catch (saveError) {
      setError(saveError.message);
      setSaving(false);
    }
  };

  return (
    <form className="mt-category-form" onSubmit={submit}>
      <div className="mt-form-row">
        <label>Name
          <input type="text" value={form.name} onChange={set("name")} placeholder="e.g. Certification study" maxLength={80} autoFocus />
        </label>
        <label>Unit
          <input type="text" value={form.unit} onChange={set("unit")} placeholder="hours" maxLength={30} />
        </label>
      </div>
      <fieldset className="mt-goal-choice">
        <legend>Goal</legend>
        {[["none", "None"], ["minimum", "Reach at least"], ["limit", "Stay under"]].map(([value, label]) => (
          <label key={value}>
            <input type="radio" name="goalType" value={value} checked={form.goalType === value} onChange={set("goalType")} />
            {label}
          </label>
        ))}
      </fieldset>
      {hasGoal ? (
        <div className="mt-form-row">
          <label>Amount ({form.unit || "hours"})
            <input type="number" min="0" step="0.25" value={form.goalAmount} onChange={set("goalAmount")} />
          </label>
          <label>From
            <input type="date" value={form.periodStart} onChange={set("periodStart")} />
          </label>
          <label>To
            <input type="date" value={form.periodEnd} onChange={set("periodEnd")} />
          </label>
        </div>
      ) : null}
      {error ? <p className="ww-todo-error" role="alert">{error}</p> : null}
      <div className="mt-form-actions">
        <button type="submit" className="mt-button mt-button-primary" disabled={saving}>{saving ? "Saving…" : "Save"}</button>
        <button type="button" className="mt-button" onClick={onCancel} disabled={saving}>Cancel</button>
      </div>
    </form>
  );
};

export default CategoryForm;
