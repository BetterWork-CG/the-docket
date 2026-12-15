import React from "react";
import { Modal } from "semantic-ui-react";
import { downloadTrackerExport } from "../../../services/jiraClient";

const currentYear = () => {
  const now = new Date();
  return `${now.getFullYear()}`;
};

// Choose a date range and categories, then download an .xlsx of totals and entries.
const ExportDialog = ({ open, onClose, categories }) => {
  const year = currentYear();
  const [from, setFrom] = React.useState(`${year}-01-01`);
  const [to, setTo] = React.useState(`${year}-12-31`);
  const [selected, setSelected] = React.useState(() => new Set());
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [includePraise, setIncludePraise] = React.useState(true);

  React.useEffect(() => {
    if (open) setSelected(new Set(categories.filter((c) => !c.archived).map((c) => c.id)));
  }, [open, categories]);

  const toggle = (id) => setSelected((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const download = async () => {
    if (!from || !to || from > to) { setError("Choose a start date on or before the end date."); return; }
    if (!selected.size) { setError("Choose at least one category."); return; }
    setBusy(true);
    setError("");
    try {
      const blob = await downloadTrackerExport({ from, to, categoryIds: [...selected], includePraise });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `my-tracker-${from}-to-${to}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      onClose();
    } catch (downloadError) {
      setError(downloadError.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} size="tiny">
      <Modal.Header>Export My Tracker to Excel</Modal.Header>
      <Modal.Content>
        <div className="mt-form-row">
          <label>From <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label>To <input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        </div>
        <fieldset className="mt-export-categories">
          <legend>Categories</legend>
          {categories.map((category) => (
            <label key={category.id}>
              <input type="checkbox" checked={selected.has(category.id)} onChange={() => toggle(category.id)} />
              {category.name}{category.archived ? " (archived)" : ""}
            </label>
          ))}
        </fieldset>
        <label className="mt-export-praise">
          <input type="checkbox" checked={includePraise} onChange={(e) => setIncludePraise(e.target.checked)} />
          Include praise &amp; feedback received in this range (its own sheet)
        </label>
        {error ? <p className="ww-todo-error" role="alert">{error}</p> : null}
      </Modal.Content>
      <Modal.Actions>
        <button type="button" className="mt-button" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="button" className="mt-button mt-button-primary" onClick={download} disabled={busy}>{busy ? "Preparing…" : "Download"}</button>
      </Modal.Actions>
    </Modal>
  );
};

export default ExportDialog;
