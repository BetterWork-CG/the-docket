import React from "react";
import { Link } from "react-router-dom";
import { fetchTrackerSummary } from "../../../services/jiraClient";
import { oneLiner } from "../../../utils/trackerView";

// One line of goal progress for the Task Management header. Hidden when no category has a goal.
const TrackerOneLiner = () => {
  const [text, setText] = React.useState("");
  React.useEffect(() => {
    let active = true;
    fetchTrackerSummary()
      .then((summary) => { if (active) setText(oneLiner(summary)); })
      .catch(() => { if (active) setText(""); });
    return () => { active = false; };
  }, []);
  if (!text) return null;
  return (
    <p className="ww-tracker-oneliner">
      <Link to="/my-tracker">My Tracker</Link>
      <span aria-hidden="true"> · </span>
      {text}
    </p>
  );
};

export default TrackerOneLiner;
