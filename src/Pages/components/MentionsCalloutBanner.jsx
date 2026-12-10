import React from "react";
import { Link } from "react-router-dom";
import { buildWorkWeekHref } from "../../utils/workWeekNavigation.js";

const formatWhen = (value) => {
  const time = Date.parse(String(value || ""));
  if (!Number.isFinite(time)) return "";
  const diffMs = Date.now() - time;
  const hours = Math.floor(diffMs / (60 * 60 * 1000));
  if (hours < 1) return "just now";
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(time).toLocaleDateString(undefined, { month: "short", day: "numeric" });
};

/** "Mentions of me" call-out: Jira comments and descriptions that @-tag the current user. */
const MentionsCalloutBanner = ({ mentions, open, onOpenChange, lookbackDays, showSeen, onShowSeenChange }) => {
  const { loading, error, items, newCount, truncated, failedIssues, refresh, setSeen } = mentions;
  const visible = showSeen ? items : items.filter((item) => !item.seen);
  const unseenIds = items.filter((item) => !item.seen).map((item) => item.id);

  return (
    <div
      className={`ww-header-banner ww-header-banner--mentions${newCount ? " ww-header-banner--mentions-new" : ""}`}
      role="region"
      aria-label="Mentions of me"
    >
      <div className="ww-header-banner-due-head">
        <button
          type="button"
          className="ww-mentions-toggle"
          aria-expanded={open}
          onClick={() => onOpenChange(!open)}
        >
          <span aria-hidden="true">{open ? "▾" : "▸"}</span>
          <span className="ww-header-banner-prefix">Mentions of me</span>
          <span className={`ww-mentions-badge${newCount ? "" : " ww-mentions-badge--zero"}`}>
            {loading && !items.length ? "…" : `${newCount} new`}
          </span>
        </button>
        <span className="ww-mentions-window">last {lookbackDays} days</span>
        <span className="ww-mentions-actions">
          <button type="button" className="ww-header-banner-due-refresh" onClick={refresh} disabled={loading}>
            {loading ? "Checking…" : "Refresh"}
          </button>
          {open && unseenIds.length > 0 ? (
            <button type="button" className="ww-header-banner-due-refresh" onClick={() => setSeen(unseenIds, true)}>
              Mark all seen
            </button>
          ) : null}
          {open ? (
            <label className="ww-mentions-show-seen">
              <input type="checkbox" checked={showSeen} onChange={(event) => onShowSeenChange(event.target.checked)} />
              Show seen
            </label>
          ) : null}
        </span>
      </div>

      {open ? (
        <>
          {error ? (
            <p className="ww-header-banner-due-status ww-header-banner-due-status--error">{error}</p>
          ) : null}
          {loading && !items.length ? (
            <p className="ww-header-banner-due-status">Checking Jira for mentions…</p>
          ) : !error && visible.length === 0 ? (
            <p className="ww-header-banner-due-status">
              {items.length ? "You're all caught up. Every mention is marked seen." : `No one has tagged you in the last ${lookbackDays} days.`}
            </p>
          ) : (
            <ul className="ww-header-banner-due-list ww-mentions-list">
              {visible.map((item) => (
                <li key={item.id} className={`ww-mentions-item${item.seen ? " ww-mentions-item--seen" : ""}`}>
                  <div className="ww-mentions-item-line">
                    <Link to={buildWorkWeekHref({ key: item.issueKey })} className="ww-header-banner-due-key">
                      {item.issueKey}
                    </Link>
                    <span className="ww-header-banner-due-summary">{item.summary || "(no summary)"}</span>
                    <span className="ww-mentions-meta">
                      {item.author || "Someone"} {item.source === "description" ? "in the description" : "in a comment"}
                      {item.createdAt ? ` · ${formatWhen(item.createdAt)}` : ""}
                    </span>
                    <button
                      type="button"
                      className="ww-mentions-seen-btn"
                      onClick={() => setSeen([item.id], !item.seen)}
                    >
                      {item.seen ? "Mark new" : "Seen"}
                    </button>
                  </div>
                  {item.snippet ? <p className="ww-mentions-snippet">{item.snippet}</p> : null}
                </li>
              ))}
            </ul>
          )}
          {truncated ? (
            <p className="ww-header-banner-due-status">Showing the 100 most recently updated issues that mention you.</p>
          ) : null}
          {failedIssues ? (
            <p className="ww-header-banner-due-status">Comments could not be read for {failedIssues} issue(s).</p>
          ) : null}
        </>
      ) : null}
    </div>
  );
};

export default MentionsCalloutBanner;
