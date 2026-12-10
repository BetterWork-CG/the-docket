import React from "react";
import { Link } from "react-router-dom";
import { buildWorkWeekHref } from "../../utils/workWeekNavigation.js";
import { buildSettingsHref, SETTINGS_SECTIONS } from "../../utils/settingsNavigation.js";
import MentionsCalloutBanner from "./MentionsCalloutBanner";
import { NEWS_TOPIC_LABELS } from "../hooks/useNewsTicker";

const NEWS_STATUS_TEXT = {
  idle: "Loading headlines…",
  loading: "Loading headlines…",
  empty: "No headlines right now. They come back when the app can reach Google News and Open-Meteo.",
  "no-topics": "Pick news topics (and your company name) in Edit header settings.",
};

const NewsTickerBanner = ({ ticker }) => {
  const { item, count, index, status } = ticker;
  return (
    <div
      className="ww-header-banner ww-header-banner--joke ww-header-banner--news"
      role="status"
      aria-live="polite"
      onMouseEnter={() => ticker.setPaused(true)}
      onMouseLeave={() => ticker.setPaused(false)}
      onFocus={() => ticker.setPaused(true)}
      onBlur={() => ticker.setPaused(false)}
    >
      <span className="ww-header-banner-prefix">
        {item ? NEWS_TOPIC_LABELS[item.topic] || "News" : "News"}:
      </span>
      <span className="ww-header-banner-text">
        {item ? (
          <>
            {item.link ? (
              <a href={item.link} target="_blank" rel="noreferrer noopener">{item.text}</a>
            ) : item.text}
            {item.source && item.link ? <span className="ww-news-source"> · {item.source}</span> : null}
          </>
        ) : NEWS_STATUS_TEXT[status] || NEWS_STATUS_TEXT.loading}
      </span>
      {count > 1 ? (
        <span className="ww-news-nav">
          <button type="button" aria-label="Previous headline" onClick={ticker.previous}>‹</button>
          <span className="ww-news-count">{(index % count) + 1}/{count}</span>
          <button type="button" aria-label="Next headline" onClick={ticker.next}>›</button>
        </span>
      ) : null}
    </div>
  );
};

const WorkWeekHeaderBanners = ({
  showJokeTicker,
  showUpcomingDueBanner,
  onShowJokeTickerChange,
  onShowUpcomingDueBannerChange,
  tickerJokes,
  jokeIndex,
  tickerMode = "jokes",
  onTickerModeChange,
  newsTicker,
  dueBannerLoading,
  dueBannerError,
  dueByDate,
  upcomingIssues,
  currentUserDisplayName,
  onRefreshUpcomingDue,
  mentionCallout,
}) => {
  const showMentionsBanner = Boolean(mentionCallout?.enabled);
  const showBannerArea = showJokeTicker || showUpcomingDueBanner || showMentionsBanner;

  return (
    <div className="ww-header-banner-wrap">
      <div className="ww-header-banner-options">
        <details>
          <summary>Header options</summary>
          <div className="ww-header-banner-controls" role="group" aria-label="Header banners">
            <label className="ww-header-banner-toggle">
              <input
                type="checkbox"
                checked={showJokeTicker}
                onChange={(event) => onShowJokeTickerChange(event.target.checked)}
              />
              Ticker
            </label>
            {onTickerModeChange ? (
              <select
                className="ww-header-banner-select"
                aria-label="Ticker content"
                value={tickerMode}
                disabled={!showJokeTicker}
                onChange={(event) => onTickerModeChange(event.target.value)}
              >
                <option value="jokes">Jokes</option>
                <option value="news">News &amp; weather</option>
              </select>
            ) : null}
            <label className="ww-header-banner-toggle">
              <input
                type="checkbox"
                checked={showUpcomingDueBanner}
                onChange={(event) => onShowUpcomingDueBannerChange(event.target.checked)}
              />
              My upcoming due dates
            </label>
            {mentionCallout ? (
              <label className="ww-header-banner-toggle">
                <input
                  type="checkbox"
                  checked={showMentionsBanner}
                  onChange={(event) => mentionCallout.onEnabledChange(event.target.checked)}
                />
                Mentions of me
                {showMentionsBanner && mentionCallout.mentions.newCount > 0 ? (
                  <span className="ww-mentions-badge">{mentionCallout.mentions.newCount}</span>
                ) : null}
              </label>
            ) : null}
            <Link
              to={buildSettingsHref(SETTINGS_SECTIONS.workWeekHeader)}
              className="ww-header-banner-edit"
            >
              Edit header settings…
            </Link>
          </div>
        </details>
      </div>

      {showBannerArea ? (
        <div className="ww-header-banners">
          {showJokeTicker && tickerMode === "news" && newsTicker ? (
            <NewsTickerBanner ticker={newsTicker} />
          ) : showJokeTicker ? (
            <div className="ww-header-banner ww-header-banner--joke" role="status" aria-live="polite">
              <span className="ww-header-banner-prefix">Office Joke Ticker:</span>
              <span className="ww-header-banner-text">
                {tickerJokes[jokeIndex % tickerJokes.length]}
              </span>
            </div>
          ) : null}

          {showUpcomingDueBanner ? (
            <div className="ww-header-banner ww-header-banner--due-dates" role="region" aria-label="My upcoming due dates">
              <div className="ww-header-banner-due-head">
                <span className="ww-header-banner-prefix">My upcoming due dates</span>
                {dueByDate ? (
                  <span className="ww-header-banner-due-window">through {dueByDate}</span>
                ) : null}
                {currentUserDisplayName ? (
                  <span className="ww-header-banner-due-user">for {currentUserDisplayName}</span>
                ) : null}
              </div>

              {dueBannerLoading ? (
                <p className="ww-header-banner-due-status">Loading your upcoming tasks…</p>
              ) : dueBannerError ? (
                <p className="ww-header-banner-due-status ww-header-banner-due-status--error">
                  {dueBannerError}
                </p>
              ) : upcomingIssues.length === 0 ? (
                <p className="ww-header-banner-due-status">
                  No upcoming tasks assigned to you in the current Dashboard due-date window.{" "}
                  <button type="button" className="ww-header-banner-due-refresh" onClick={onRefreshUpcomingDue}>
                    Check again
                  </button>{" "}
                  or <Link to="/dashboard">refresh the Dashboard</Link> for the latest data.
                </p>
              ) : (
                <ul className="ww-header-banner-due-list">
                  {upcomingIssues.map((issue) => {
                    const issueKey = String(issue.key || "").trim();
                    const summary = String(issue.summary || "").trim() || "(no summary)";
                    return (
                      <li key={issueKey || summary} className="ww-header-banner-due-item">
                        <Link to={buildWorkWeekHref({ key: issueKey })} className="ww-header-banner-due-key">
                          {issueKey || "Issue"}
                        </Link>
                        <span className="ww-header-banner-due-summary">{summary}</span>
                        {issue.dueDate ? (
                          <span className="ww-header-banner-due-date">due {issue.dueDate}</span>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ) : null}

          {showMentionsBanner ? (
            <MentionsCalloutBanner
              mentions={mentionCallout.mentions}
              open={mentionCallout.open}
              onOpenChange={mentionCallout.onOpenChange}
              lookbackDays={mentionCallout.lookbackDays}
              showSeen={mentionCallout.showSeen}
              onShowSeenChange={mentionCallout.onShowSeenChange}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
};

export default WorkWeekHeaderBanners;
