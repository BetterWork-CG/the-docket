import React from "react";
import { FiCalendar, FiCheckSquare, FiClock, FiStar, FiTarget } from "react-icons/fi";
import { Container } from "semantic-ui-react";
import CollapsibleSection from "../Components/CollapsibleSection";
import TodoList from "./components/TodoList";
import CategoryForm from "./components/tracker/CategoryForm";
import CategoryCard from "./components/tracker/CategoryCard";
import ExportDialog from "./components/tracker/ExportDialog";
import MyGoals from "./components/goals/MyGoals";
import QuickLogDialog from "./components/praise/QuickLogDialog";
import PraiseList from "./components/praise/PraiseList";
import ReviewDraftDialog from "./components/review/ReviewDraftDialog";
import CalendarPanel from "./components/calendar/CalendarPanel";
import { formatPraiseText } from "../../shared/praiseText.mjs";
import {
  createTrackerCategory,
  createTrackerEntry,
  deletePraise,
  deleteTrackerCategory,
  deleteTrackerEntry,
  fetchGoals,
  fetchPraise,
  fetchPraiseTypes,
  fetchTrackerCategories,
  fetchTrackerEntries,
  fetchTrackerSummary,
  updateTrackerCategory,
  updateTrackerEntry,
} from "../services/jiraClient";
import { saveChatSessionArtifact } from "../utils/chatSessionContext";
import { formatTrackerText, localToday } from "../utils/trackerView";
import "./workWeekTaskElements.css";
import "./myTracker.css";

const NEW_CATEGORY = "__new__";
const CHAT_LOOKBACK_DAYS = 90;

const daysAgo = (iso, days) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - days)).toISOString().slice(0, 10);
};

const MyTracker = () => {
  const today = localToday();
  const [summary, setSummary] = React.useState([]);
  const [allCategories, setAllCategories] = React.useState([]);
  const [entries, setEntries] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");
  const [notice, setNotice] = React.useState("");
  const [showArchived, setShowArchived] = React.useState(false);
  const [adding, setAdding] = React.useState(false);
  const [exportOpen, setExportOpen] = React.useState(false);
  const [quick, setQuick] = React.useState({ entryDate: today, categoryId: "", amount: "", note: "" });
  const [quickError, setQuickError] = React.useState("");
  const [praise, setPraise] = React.useState([]);
  const [praiseTypes, setPraiseTypes] = React.useState([]);
  const [goals, setGoals] = React.useState([]);
  const [praiseDialog, setPraiseDialog] = React.useState({ open: false, entry: null });
  const [weekOpen, setWeekOpen] = React.useState(false);

  const loadPraise = React.useCallback(async () => {
    try {
      const [items, types, nextGoals] = await Promise.all([fetchPraise(), fetchPraiseTypes(), fetchGoals()]);
      setPraise(items);
      setPraiseTypes(types);
      setGoals(nextGoals);
    } catch (loadError) {
      setError(`Praise and feedback could not be loaded. ${loadError.message}`);
    }
  }, []);
  React.useEffect(() => { void loadPraise(); }, [loadPraise]);

  const load = React.useCallback(async () => {
    try {
      const [nextSummary, categories, nextEntries] = await Promise.all([
        fetchTrackerSummary({ includeArchived: true }), fetchTrackerCategories({ includeArchived: true }), fetchTrackerEntries(),
      ]);
      setSummary(nextSummary);
      setAllCategories(categories);
      setEntries(nextEntries);
      setError("");
    } catch (loadError) {
      setError(`My Tracker could not be loaded. ${loadError.message}`);
    } finally {
      setLoading(false);
    }
  }, []);
  React.useEffect(() => { void load(); }, [load]);

  const active = summary.filter((row) => !row.category.archived);
  const archivedCategories = allCategories.filter((category) => category.archived);
  const run = async (action, message = "") => {
    setNotice("");
    try {
      await action();
      await load();
      if (message) setNotice(message);
    } catch (actionError) {
      setError(actionError.message);
    }
  };

  const quickCategoryId = active.some((row) => String(row.category.id) === quick.categoryId)
    ? quick.categoryId
    : String(active[0]?.category.id || "");
  const addEntry = async (event) => {
    event.preventDefault();
    if (!quickCategoryId) { setQuickError("Add a category first."); return; }
    if (!(Number(quick.amount) > 0)) { setQuickError("Enter an amount greater than 0."); return; }
    setQuickError("");
    try {
      await createTrackerEntry({ categoryId: Number(quickCategoryId), entryDate: quick.entryDate, amount: Number(quick.amount), note: quick.note });
      setQuick((prev) => ({ ...prev, amount: "", note: "" }));
      await load();
    } catch (addError) {
      setQuickError(addError.message);
    }
  };

  const archive = (category) => run(async () => {
    const result = await deleteTrackerCategory(category.id);
    setNotice(result === "archived"
      ? `${category.name} was archived. Its entries are kept; show archived items to restore it.`
      : `${category.name} was removed.`);
  });

  const addToChat = () => {
    const withinWindow = (entry) => {
      const row = summary.find((item) => item.category.id === entry.categoryId);
      if (row?.hasGoal) return entry.entryDate >= row.category.periodStart && entry.entryDate <= row.category.periodEnd;
      return entry.entryDate >= daysAgo(today, CHAT_LOOKBACK_DAYS);
    };
    const yearStart = `${today.slice(0, 4)}-01-01`;
    const praiseThisYear = praise.filter((item) => item.receivedDate >= yearStart && item.receivedDate <= today);
    saveChatSessionArtifact({
      type: "personal_tracker",
      label: "My Tracker",
      content: [
        formatTrackerText(active, entries.filter(withinWindow), { title: `My Tracker (as of ${today})` }),
        formatPraiseText(praiseThisYear, { from: yearStart, to: today }),
      ].join("\n\n"),
      meta: { asOf: today },
    });
    setNotice("Added to Chat. Open the Chat tab to ask about it.");
  };

  const cards = showArchived ? summary : active;

  return (
    <Container fluid className="work-week-page my-tracker-page">
      <h1 className="mt-page-title">My Tracker</h1>
      <p className="mt-page-intro">Your goals and your own records: training, time off and anything else you track. Stored only on this computer.</p>
      {error ? <p className="ww-todo-error" role="alert">{error} <button type="button" onClick={() => { setError(""); void load(); }}>Retry</button></p> : null}
      {notice ? <p className="mt-notice" role="status">{notice}</p> : null}
      <div className="mt-toolbar mt-page-actions">
        <button type="button" className="mt-button mt-button-primary" onClick={() => setPraiseDialog({ open: true, entry: null })}>+ Quick log</button>
        <button type="button" className="mt-button" onClick={() => setWeekOpen(true)}>Week in review</button>
        <span className="mt-card-meta">Log praise, feedback or an award the moment you get it. Build a week in review whenever you want a record of the week.</span>
      </div>

      <CollapsibleSection title="My goals" icon={<FiTarget />} storageKey="my-tracker-goals-open" defaultOpen>
        <MyGoals trackerSummary={summary} onChanged={loadPraise} />
      </CollapsibleSection>

      <CollapsibleSection title="Praise & feedback" icon={<FiStar />} storageKey="my-tracker-praise-open" defaultOpen>
        <PraiseList
          entries={praise}
          types={praiseTypes}
          goals={goals}
          yearCount={praise.filter((item) => item.receivedDate.slice(0, 4) === today.slice(0, 4)).length}
          onEdit={(entry) => setPraiseDialog({ open: true, entry })}
          onDelete={(entry) => {
            if (!window.confirm(`Delete the ${entry.typeName.toLowerCase()} received ${entry.receivedDate}? This can’t be undone.`)) return;
            void run(async () => { await deletePraise(entry.id); await loadPraise(); }, "Deleted.");
          }}
        />
      </CollapsibleSection>

      <CollapsibleSection title="Tracking" icon={<FiClock />} storageKey="my-tracker-tracking-open" defaultOpen>
        <div className="mt-toolbar">
          <button type="button" className="mt-button mt-button-primary" onClick={() => setAdding(true)} disabled={adding}>+ Track something new</button>
          <button type="button" className="mt-button" onClick={addToChat} disabled={!active.length && !praise.length}>Add to chat</button>
          <button type="button" className="mt-button" onClick={() => setExportOpen(true)} disabled={!allCategories.length}>Export to Excel</button>
          {archivedCategories.length ? (
            <label className="mt-archived-toggle">
              <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
              Show archived ({archivedCategories.length})
            </label>
          ) : null}
        </div>

        {adding ? (
          <section className="mt-card">
            <h3 className="mt-card-title">Track something new</h3>
            <CategoryForm
              onSave={async (values) => {
                const created = await createTrackerCategory(values);
                setAdding(false);
                setQuick((prev) => ({ ...prev, categoryId: String(created.id) }));
                await load();
              }}
              onCancel={() => setAdding(false)}
            />
          </section>
        ) : null}

        <form className="mt-quick-add" onSubmit={addEntry}>
          <label>Date <input type="date" value={quick.entryDate} onChange={(e) => setQuick({ ...quick, entryDate: e.target.value })} /></label>
          <label>Category
            <select
              value={quickCategoryId}
              onChange={(e) => {
                if (e.target.value === NEW_CATEGORY) setAdding(true);
                else setQuick({ ...quick, categoryId: e.target.value });
              }}
            >
              {active.map((row) => <option key={row.category.id} value={row.category.id}>{row.category.name}</option>)}
              <option value={NEW_CATEGORY}>+ New category…</option>
            </select>
          </label>
          <label>Amount <input type="number" min="0" step="0.25" value={quick.amount} onChange={(e) => setQuick({ ...quick, amount: e.target.value })} placeholder="1.5" /></label>
          <label className="mt-quick-note">Note <input type="text" value={quick.note} onChange={(e) => setQuick({ ...quick, note: e.target.value })} placeholder="Course name, reason…" maxLength={1000} /></label>
          <button type="submit" className="mt-button mt-button-primary">Add</button>
        </form>
        {quickError ? <p className="ww-todo-error" role="alert">{quickError}</p> : null}

        {loading ? <p role="status">Loading My Tracker…</p> : null}
        {!loading && !cards.length ? <p className="mt-card-meta">Nothing tracked yet. Use “Track something new” to add an item.</p> : null}
        <div className="mt-cards">
          {cards.map((row) => (
            <CategoryCard
              key={row.category.id}
              row={row}
              entries={entries.filter((entry) => entry.categoryId === row.category.id)}
              onSaveCategory={async (id, values) => { await updateTrackerCategory(id, values); await load(); }}
              onArchive={archive}
              onRestore={(id) => run(() => updateTrackerCategory(id, { archived: false }), "Restored.")}
              onUpdateEntry={async (id, patch) => { await updateTrackerEntry(id, patch); await load(); }}
              onDeleteEntry={(id) => run(() => deleteTrackerEntry(id))}
            />
          ))}
        </div>
      </CollapsibleSection>

      <CollapsibleSection title="Calendar" icon={<FiCalendar />} storageKey="my-tracker-calendar-open" defaultOpen>
        <CalendarPanel categories={allCategories} onLogged={() => void load()} />
      </CollapsibleSection>

      <CollapsibleSection title="To-Dos" icon={<FiCheckSquare />} storageKey="my-tracker-todos-open" defaultOpen>
        <p className="mt-card-meta">Tick “On Task Mgmt” for the to-dos you also want on the Task Management page.</p>
        <div className="ww-reminders-block">
          <TodoList mode="all" />
        </div>
      </CollapsibleSection>

      <QuickLogDialog
        open={praiseDialog.open}
        entry={praiseDialog.entry}
        types={praiseTypes}
        goals={goals}
        onClose={() => setPraiseDialog({ open: false, entry: null })}
        onSaved={() => { void loadPraise(); setNotice(praiseDialog.entry ? "Saved." : "Logged."); }}
        onTypesChanged={loadPraise}
      />
      <ReviewDraftDialog open={weekOpen} mode="week" onClose={() => setWeekOpen(false)} />
      <ExportDialog open={exportOpen} onClose={() => setExportOpen(false)} categories={allCategories} />
    </Container>
  );
};

export default MyTracker;
