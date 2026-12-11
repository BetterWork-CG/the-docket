import React from "react";
import { Form } from "semantic-ui-react";
import SettingsSection from "./SettingsSection";
import { MENTION_LOOKBACK_OPTIONS } from "../../hooks/useWorkWeekHeaderPreferences";
import {
  NEWS_TICKER_REGIONS,
  NEWS_TICKER_SOURCES,
  NEWS_TICKER_TOPICS,
  MAX_COMPANY_NAME_LENGTH,
  MAX_LOCAL_AREA_LENGTH,
} from "../../../../shared/newsTickerRegions.mjs";
import { SETTINGS_SECTIONS } from "../../../utils/settingsNavigation.js";

const lookbackOptions = MENTION_LOOKBACK_OPTIONS.map((days) => ({ key: days, value: days, text: `Last ${days} days` }));

const tickerModeOptions = [
  { key: "jokes", value: "jokes", text: "Jokes" },
  { key: "news", value: "news", text: "News & weather" },
];

const regionOptions = NEWS_TICKER_REGIONS.map((region) => ({
  key: region.id,
  value: region.id,
  text: region.group === "Countries" || region.id === "world" ? region.label : `${region.label} (continent)`,
}));

const sourceOptions = NEWS_TICKER_SOURCES.map((source) => ({ key: source.id, value: source.id, text: source.label }));

const unitOptions = [
  { key: "auto", value: "auto", text: "Match region" },
  { key: "F", value: "F", text: "°F" },
  { key: "C", value: "C", text: "°C" },
];

const WorkWeekHeaderSection = ({ headerPrefs, setHeaderPrefs, focused = false }) => (
  <SettingsSection
    id={SETTINGS_SECTIONS.workWeekHeader}
    focused={focused}
    title="Work Week header"
    description="Optional joke or news and weather ticker, upcoming due-date banner and @-mention call-out at the top of Work Week."
  >
    <p style={{ fontSize: "0.85rem", color: "var(--color-muted)", marginTop: 0 }}>
      The due-date banner uses the latest Dashboard snapshot, filtered to issues assigned to you
      (same upcoming-due window as Dashboard → Upcoming due). Refresh Dashboard after changing
      due-date filters.
    </p>
    <p style={{ fontSize: "0.85rem", color: "var(--color-muted)" }}>
      The mentions call-out lists Jira comments and issue descriptions where someone else @-tagged you,
      on issues that are not Done. Items you mark seen are remembered for this Jira site.
    </p>
    <Form>
      <Form.Checkbox
        label="Show ticker"
        checked={headerPrefs.showJokeTicker}
        onChange={(_e, { checked }) => setHeaderPrefs((prev) => ({ ...prev, showJokeTicker: Boolean(checked) }))}
      />
      <Form.Select
        label="Ticker shows"
        options={tickerModeOptions}
        value={headerPrefs.tickerMode}
        disabled={!headerPrefs.showJokeTicker}
        onChange={(_e, { value }) => setHeaderPrefs((prev) => ({ ...prev, tickerMode: value }))}
        style={{ maxWidth: "14rem" }}
      />
      {headerPrefs.tickerMode === "news" ? (
        <div style={{ margin: "0 0 1rem 0", paddingLeft: "0.75rem", borderLeft: "2px solid var(--color-line)" }}>
          <p style={{ fontSize: "0.85rem", color: "var(--color-muted)", marginTop: 0 }}>
            Headlines come from Google News and current conditions from Open-Meteo, fetched by the local
            API server (no API keys). Your company name and area stay in this device&apos;s settings.
          </p>
          <Form.Group inline style={{ flexWrap: "wrap" }}>
            <label>Topics</label>
            {NEWS_TICKER_TOPICS.map((topic) => (
              <Form.Checkbox
                key={topic.id}
                label={topic.label}
                checked={headerPrefs.newsTopics.includes(topic.id)}
                onChange={(_e, { checked }) => setHeaderPrefs((prev) => ({
                  ...prev,
                  newsTopics: checked
                    ? [...new Set([...prev.newsTopics, topic.id])]
                    : prev.newsTopics.filter((id) => id !== topic.id),
                }))}
              />
            ))}
          </Form.Group>
          <Form.Select
            label="News sources"
            options={sourceOptions}
            value={headerPrefs.newsSources}
            onChange={(_e, { value }) => setHeaderPrefs((prev) => ({ ...prev, newsSources: value }))}
            style={{ maxWidth: "30rem" }}
          />
          <p style={{ fontSize: "0.8rem", color: "var(--color-muted)", marginTop: "-0.5rem" }}>
            Trusted outlets are picked for factual reporting, not politics: AP, Reuters, BBC, Bloomberg and Axios,
            plus telecom and AI trade press. Headlines from any other site are left out.
          </p>
          <Form.Input
            label="Company name"
            placeholder="Your company, as it appears in the news"
            value={headerPrefs.newsCompany}
            maxLength={MAX_COMPANY_NAME_LENGTH}
            disabled={!headerPrefs.newsTopics.includes("company")}
            onChange={(_e, { value }) => setHeaderPrefs((prev) => ({ ...prev, newsCompany: value }))}
            style={{ maxWidth: "22rem" }}
          />
          <Form.Group widths="equal" style={{ maxWidth: "40rem" }}>
            <Form.Select
              label="Weather region"
              search
              options={regionOptions}
              value={headerPrefs.newsRegion}
              disabled={!headerPrefs.newsTopics.includes("weather")}
              onChange={(_e, { value }) => setHeaderPrefs((prev) => ({ ...prev, newsRegion: value }))}
            />
            <Form.Input
              label="City or area (optional)"
              placeholder="e.g. Dallas"
              value={headerPrefs.newsArea}
              maxLength={MAX_LOCAL_AREA_LENGTH}
              disabled={!headerPrefs.newsTopics.includes("weather")}
              onChange={(_e, { value }) => setHeaderPrefs((prev) => ({ ...prev, newsArea: value }))}
            />
            <Form.Select
              label="Temperature"
              options={unitOptions}
              value={headerPrefs.newsUnit}
              disabled={!headerPrefs.newsTopics.includes("weather")}
              onChange={(_e, { value }) => setHeaderPrefs((prev) => ({ ...prev, newsUnit: value }))}
            />
          </Form.Group>
          <p style={{ fontSize: "0.8rem", color: "var(--color-muted)", marginTop: "-0.5rem" }}>
            A city or area narrows weather to that place; otherwise the ticker shows a few major cities in the region.
          </p>
        </div>
      ) : null}
      <Form.Checkbox
        label="Show my upcoming due dates banner (issues assigned to you)"
        checked={headerPrefs.showUpcomingDueBanner}
        onChange={(_e, { checked }) => setHeaderPrefs((prev) => ({ ...prev, showUpcomingDueBanner: Boolean(checked) }))}
      />
      <Form.Checkbox
        label="Show mentions of me (Jira comments and descriptions where you are @-tagged)"
        checked={headerPrefs.showMentionsBanner}
        onChange={(_e, { checked }) => setHeaderPrefs((prev) => ({ ...prev, showMentionsBanner: Boolean(checked) }))}
      />
      <Form.Select
        label="Look back for mentions"
        options={lookbackOptions}
        value={headerPrefs.mentionLookbackDays}
        disabled={!headerPrefs.showMentionsBanner}
        onChange={(_e, { value }) => setHeaderPrefs((prev) => ({ ...prev, mentionLookbackDays: Number(value) }))}
        style={{ maxWidth: "14rem" }}
      />
    </Form>
  </SettingsSection>
);

export default WorkWeekHeaderSection;
