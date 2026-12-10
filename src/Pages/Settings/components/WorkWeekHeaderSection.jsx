import React from "react";
import { Form } from "semantic-ui-react";
import SettingsSection from "./SettingsSection";
import { MENTION_LOOKBACK_OPTIONS } from "../../hooks/useWorkWeekHeaderPreferences";
import { SETTINGS_SECTIONS } from "../../../utils/settingsNavigation.js";

const lookbackOptions = MENTION_LOOKBACK_OPTIONS.map((days) => ({ key: days, value: days, text: `Last ${days} days` }));

const WorkWeekHeaderSection = ({ headerPrefs, setHeaderPrefs, focused = false }) => (
  <SettingsSection
    id={SETTINGS_SECTIONS.workWeekHeader}
    focused={focused}
    title="Work Week header"
    description="Optional joke ticker, upcoming due-date banner and @-mention call-out at the top of Work Week."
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
        label="Show joke ticker"
        checked={headerPrefs.showJokeTicker}
        onChange={(_e, { checked }) => setHeaderPrefs((prev) => ({ ...prev, showJokeTicker: Boolean(checked) }))}
      />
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
