import React from "react";
import { fetchGoals, fetchProfile } from "../../../services/jiraClient";
import GoalsEditor from "./GoalsEditor";
import "./goals.css";

const criteriaList = (criteria) => String(criteria || "")
  .split(/\r?\n/)
  .map((line) => line.replace(/^\s*[-*•]\s*/, "").trim())
  .filter(Boolean);

/** "My goals" on My Tracker: the saved goals, their criteria, and the Edit goals entry point. */
const MyGoals = ({ trackerSummary = [], onChanged }) => {
  const [goals, setGoals] = React.useState([]);
  const [profile, setProfile] = React.useState(null);
  const [error, setError] = React.useState("");
  const [editing, setEditing] = React.useState(false);

  const load = React.useCallback(async () => {
    try {
      const [nextGoals, nextProfile] = await Promise.all([fetchGoals(), fetchProfile()]);
      setGoals(nextGoals);
      setProfile(nextProfile);
      setError("");
    } catch (loadError) {
      setError(`Your goals could not be loaded. ${loadError.message}`);
    }
  }, []);
  React.useEffect(() => { void load(); }, [load]);

  const trackerName = (id) => trackerSummary.find((row) => String(row.category.id) === String(id))?.category.name;
  const aboutLine = profile ? [profile.role, profile.level, profile.team].filter(Boolean).join(" · ") : "";

  return (
    <div className="goals-section">
      <div className="mt-toolbar">
        <button type="button" className="mt-button mt-button-primary" onClick={() => setEditing(true)}>
          {goals.length ? "Edit goals" : "Add my goals"}
        </button>
        {aboutLine ? <span className="mt-card-meta goals-about">About you: {aboutLine}</span> : null}
      </div>
      {error ? <p className="ww-todo-error" role="alert">{error}</p> : null}
      {!goals.length && !error ? (
        <p className="goals-hint">
          Add the goals you'll be reviewed on and how you'll know each is met. Your 1:1 Prep and PWB Review reports use them
          to show progress goal by goal.
        </p>
      ) : null}
      <div className="goals-list">
        {goals.map((goal) => {
          const criteria = criteriaList(goal.criteria);
          const issues = goal.links.filter((link) => link.type === "jira_issue").map((link) => link.ref);
          const tracked = goal.links.filter((link) => link.type === "tracker_category").map((link) => trackerName(link.ref)).filter(Boolean);
          return (
            <section key={goal.id} className="mt-card goals-list-item">
              <h4>{goal.title}</h4>
              {criteria.length ? <ul>{criteria.map((item) => <li key={item}>{item}</li>)}</ul> : <p className="goals-meta">No success criteria yet.</p>}
              <p className="goals-meta">
                {[goal.category, goal.periodStart || goal.periodEnd ? `${goal.periodStart || "…"} to ${goal.periodEnd || "…"}` : ""].filter(Boolean).join(" · ")}
              </p>
              {issues.length ? <p className="goals-meta">Jira: {issues.join(", ")}</p> : null}
              {tracked.length ? <p className="goals-meta">Tracked: {tracked.join(", ")}</p> : null}
            </section>
          );
        })}
      </div>
      <GoalsEditor
        open={editing}
        onClose={() => setEditing(false)}
        onSaved={() => { void load(); onChanged?.(); }}
      />
    </div>
  );
};

export default MyGoals;
