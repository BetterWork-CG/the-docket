import React from "react";
import { Grid, Segment } from "semantic-ui-react";
import WorkWeekHeaderBanners from "./WorkWeekHeaderBanners";
import { usePersistedState } from "../hooks/usePersistedState";
import TodoList from "./TodoList";
import TrackerOneLiner from "./tracker/TrackerOneLiner";
import ReviewDraftDialog from "./review/ReviewDraftDialog";

const TODAY_DETAILS_COLLAPSE_KEY = "ww-today-details-open";

const TaskManagerHeaderPanel = ({
  showJokeTicker,
  showUpcomingDueBanner,
  onShowJokeTickerChange,
  onShowUpcomingDueBannerChange,
  tickerJokes,
  jokeIndex,
  tickerMode,
  onTickerModeChange,
  newsTicker,
  dueBannerLoading,
  dueBannerError,
  dueByDate,
  upcomingIssues,
  currentUserDisplayName,
  onRefreshUpcomingDue,
  mentionCallout,
  fullDateLabel,
  monthLabel,
  calendarCells,
  todayDay,
  weeklyPlanPanel,
}) => {
  const [detailsOpen, setDetailsOpen] = usePersistedState(TODAY_DETAILS_COLLAPSE_KEY, true);
  const [eodOpen, setEodOpen] = React.useState(false);

  return (
    <>
      <WorkWeekHeaderBanners
        showJokeTicker={showJokeTicker}
        showUpcomingDueBanner={showUpcomingDueBanner}
        onShowJokeTickerChange={onShowJokeTickerChange}
        onShowUpcomingDueBannerChange={onShowUpcomingDueBannerChange}
        tickerJokes={tickerJokes}
        jokeIndex={jokeIndex}
        tickerMode={tickerMode}
        onTickerModeChange={onTickerModeChange}
        newsTicker={newsTicker}
        dueBannerLoading={dueBannerLoading}
        dueBannerError={dueBannerError}
        dueByDate={dueByDate}
        upcomingIssues={upcomingIssues}
        currentUserDisplayName={currentUserDisplayName}
        onRefreshUpcomingDue={onRefreshUpcomingDue}
        mentionCallout={mentionCallout}
      />

      <Grid columns={1} stackable>
        <Grid.Row>
          <Grid.Column>
            <Segment className="ww-date-calendar-segment">
              <div className="ww-date-block">
                <p className="ww-date-label">Today</p>
                <p className="ww-date-value">{fullDateLabel}</p>
                <div className="ww-date-actions">
                  <button
                    type="button"
                    className="ww-date-toggle"
                    onClick={() => setDetailsOpen((open) => !open)}
                    aria-expanded={detailsOpen}
                  >
                    {detailsOpen ? "Hide calendar & to do" : "Show calendar & to do"}
                    <span className={`ww-date-toggle-chevron${detailsOpen ? " open" : ""}`}>›</span>
                  </button>
                  <button type="button" className="mt-button ww-eod-button" onClick={() => setEodOpen(true)}>End of day</button>
                </div>
                <TrackerOneLiner />
                <ReviewDraftDialog open={eodOpen} mode="day" onClose={() => setEodOpen(false)} />
              </div>

              {detailsOpen ? (
                <>
                  <div className="ww-calendar-block">
                    <p className="ww-calendar-month">{monthLabel}</p>
                    <div className="ww-calendar-weekdays">
                      {["S", "M", "T", "W", "T", "F", "S"].map((letter, idx) => (
                        <span key={`weekday-${letter}-${idx}`}>{letter}</span>
                      ))}
                    </div>
                    <div className="ww-calendar-grid">
                      {calendarCells.map((day, idx) => {
                        const isToday = day === todayDay;
                        return (
                          <span
                            key={`calendar-day-${idx}`}
                            className={`ww-calendar-cell ${isToday ? "ww-calendar-today" : ""}`}
                          >
                            {day || ""}
                          </span>
                        );
                      })}
                    </div>
                  </div>

                  <div className="ww-reminders-block">
                    <p className="ww-reminders-label">To Do</p>
                    <TodoList mode="taskManagement" />

                    {weeklyPlanPanel ? (
                      <div className="ww-weekly-plan-block">{weeklyPlanPanel}</div>
                    ) : null}
                  </div>
                </>
              ) : null}
            </Segment>
          </Grid.Column>
        </Grid.Row>
      </Grid>
    </>
  );
};

export default TaskManagerHeaderPanel;
