import React from "react";
import { Button } from "semantic-ui-react";
import { SUGGESTED_JQLS } from "../../utils/workWeekStorage.js";

/**
 * Shown in the Suggestions tab of the My Flow report: ready-made JQL queries for The Docket card.
 */
const FlowReportSuggestions = ({ suggestions = SUGGESTED_JQLS }) => {
  const [copiedId, setCopiedId] = React.useState("");
  if (!suggestions?.length) return null;

  const handleCopy = async (item) => {
    try {
      await navigator.clipboard.writeText(item.jql);
      setCopiedId(item.id);
      window.setTimeout(() => setCopiedId((current) => (current === item.id ? "" : current)), 2000);
    } catch {
      setCopiedId("");
    }
  };

  return (
    <div className="fr-jql-suggestions" style={{ marginTop: 16 }}>
      <h2 style={{ margin: "0 0 4px" }}>Suggested Docket queries</h2>
      <p className="fr-sub" style={{ margin: "0 0 12px" }}>
        Suggested queries for <strong>The Docket</strong> card. Paste one into any of its 10 JQL slots, or select{" "}
        <strong>Reset Saved Queries</strong> there to load both as your first two slots.
      </p>
      {suggestions.map((item) => (
        <div key={item.id} className="fr-card" style={{ marginBottom: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <h3 style={{ margin: 0 }}>{item.label}</h3>
            <Button basic size="small" onClick={() => handleCopy(item)}>
              {copiedId === item.id ? "✓ Copied" : "Copy JQL"}
            </Button>
          </div>
          <p className="fr-sub">{item.description}</p>
          <code style={{ display: "block", whiteSpace: "pre-wrap", fontSize: 12 }}>{item.jql}</code>
        </div>
      ))}
    </div>
  );
};

export default FlowReportSuggestions;
