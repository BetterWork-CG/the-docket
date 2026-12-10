import React from "react";
import { useTodos } from "../hooks/useTodos";
import { isShownOnTaskManagement } from "../../utils/trackerView";

const PRIORITY_LABELS = {
  1: "P1 – Highest",
  2: "P2 – High",
  3: "P3 – Medium",
  4: "P4 – Low",
  5: "P5 – Lowest",
};

// The personal To-Do list. mode "taskManagement" shows only to-dos marked to show there;
// mode "all" (My Tracker) shows every to-do plus the "show on Task Management" controls.
const TodoList = ({ mode = "taskManagement" }) => {
  const {
    sorted: allTodos,
    error: todosError,
    recoveryNotice: todosRecoveryNotice,
    loading: todosLoading,
    handleRetry: onTodoRetry,
    loadTodos: onTodoReload,
    canAdd: canAddTodo,
    handleTextChange: onTodoTextChange,
    handlePriorityChange: onTodoPriorityChange,
    handleDueDateChange: onTodoDueDateChange,
    handleDoneChange: onTodoDoneChange,
    handleDelete: onTodoDelete,
    handleAdd: onTodoAdd,
    handleClearCompleted: onTodoClearCompleted,
    handleShowChange,
    handleShowAll,
    activeCount,
    maxTodos,
  } = useTodos();
  const showVisibility = mode === "all";
  const todos = showVisibility ? allTodos : (allTodos || []).filter(isShownOnTaskManagement);
  const saved = (allTodos || []).filter((row) => row.id !== null && !row.deleting);
  const allShown = saved.length > 0 && saved.every(isShownOnTaskManagement);
  const hiddenCount = showVisibility ? 0 : (allTodos || []).filter((row) => !isShownOnTaskManagement(row)).length;

  return (
    <>
      {todosError ? (
        <p className="ww-todo-error" role="alert">{todosError} <button type="button" onClick={onTodoReload} disabled={todosLoading}>Retry loading</button></p>
      ) : null}
      {todosRecoveryNotice && <p role="status">{todosRecoveryNotice}</p>}
      {todosLoading && <p role="status">Loading To Dos…</p>}
      {showVisibility && saved.length ? (
        <label className="ww-todo-show-all">
          <input
            type="checkbox"
            checked={allShown}
            onChange={(e) => handleShowAll(e.target.checked)}
          />
          {allShown ? "Clear all from Task Management" : "Show all on Task Management"}
        </label>
      ) : null}
      <ul className="ww-reminders-list">
        {(todos || []).map((row) => (
          <li
            key={row.clientId}
            className={`ww-reminder-row${row.done ? " ww-reminder-row-done" : ""}`}
          >
            <div className="ww-todo-row">
              <input
                type="checkbox"
                className="ww-reminder-check"
                checked={row.done}
                onChange={(e) => onTodoDoneChange(row._index, e.target.checked)}
                disabled={row.deleting || !String(row.text || "").trim()}
                title={
                  !String(row.text || "").trim()
                    ? "Enter a to do before marking it done."
                    : undefined
                }
                aria-label={`To do ${row._index + 1} done`}
              />
              <input
                type="text"
                className="ww-reminder-input ww-todo-text"
                value={row.text}
                onChange={(e) => onTodoTextChange(row._index, e.target.value)}
                placeholder="To do…"
                aria-label={`To do ${row._index + 1} text`}
                disabled={row.done || row.deleting}
              />
              <select
                className="ww-todo-priority"
                value={row.priority}
                onChange={(e) => onTodoPriorityChange(row._index, e.target.value)}
                aria-label={`To do ${row._index + 1} priority`}
                disabled={row.done || row.deleting}
              >
                {[1, 2, 3, 4, 5].map((p) => (
                  <option key={p} value={p}>{PRIORITY_LABELS[p]}</option>
                ))}
              </select>
              <input
                type="date"
                className="ww-todo-due"
                value={row.dueDate || ""}
                onChange={(e) => onTodoDueDateChange(row._index, e.target.value)}
                aria-label={`To do ${row._index + 1} due date`}
                disabled={row.done || row.deleting}
              />
              {showVisibility ? (
                <label className="ww-todo-show" title="Show this to do on the Task Management page">
                  <input
                    type="checkbox"
                    checked={isShownOnTaskManagement(row)}
                    onChange={(e) => handleShowChange(row._index, e.target.checked)}
                    disabled={row.deleting || row.id === null}
                    aria-label={`Show to do ${row._index + 1} on Task Management`}
                  />
                  <span>On Task Mgmt</span>
                </label>
              ) : null}
              <button
                type="button"
                className="ww-todo-delete"
                onClick={() => onTodoDelete(row._index)}
                aria-label={`Delete to do ${row._index + 1}`}
                title="Delete"
                disabled={row.deleting}
              >
                ×
              </button>
            </div>
            {row.saveError ? (
              <p className="ww-todo-error" role="alert">
                {row.saveError} <button type="button" onClick={() => onTodoRetry(row._index)}>Retry</button>
              </p>
            ) : row.saving ? (
              <span role="status">{row.deleting ? "Deleting…" : "Saving…"}</span>
            ) : null}
          </li>
        ))}
      </ul>

      <div className="ww-todo-actions">
        {canAddTodo ? (
          <button
            type="button"
            className="ww-todo-add"
            onClick={onTodoAdd}
          >
            + Add to do
          </button>
        ) : null}
        {(todos || []).some((t) => t.done) ? (
          <button
            type="button"
            className="ww-todo-clear-completed"
            onClick={() => onTodoClearCompleted(showVisibility ? undefined : isShownOnTaskManagement)}
          >
            Clear completed
          </button>
        ) : null}
      </div>
      {!todosLoading && !todosError && activeCount >= maxTodos ? (
        <p className="ww-todo-hidden-note">
          {maxTodos} open to dos is the limit{hiddenCount ? ", including ones shown only on My Tracker" : ""}. Finish or delete one to add another.
        </p>
      ) : null}
      {hiddenCount ? (
        <p className="ww-todo-hidden-note">
          {hiddenCount} more on <a href="#/my-tracker">My Tracker</a>
        </p>
      ) : null}
    </>
  );
};

export default TodoList;
