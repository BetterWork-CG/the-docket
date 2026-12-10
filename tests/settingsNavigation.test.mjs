import test from "node:test";
import assert from "node:assert/strict";
import {
  SETTINGS_SECTIONS,
  buildSettingsHref,
  getRequestedSettingsSection,
} from "../src/utils/settingsNavigation.js";

test("buildSettingsHref links to a Settings section", () => {
  assert.equal(buildSettingsHref(SETTINGS_SECTIONS.workWeekHeader), "/settings?section=work-week-header");
});

test("buildSettingsHref without a section links to Settings", () => {
  assert.equal(buildSettingsHref(), "/settings");
  assert.equal(buildSettingsHref("  "), "/settings");
});

test("getRequestedSettingsSection reads the section param", () => {
  assert.equal(getRequestedSettingsSection(new URLSearchParams("section=work-week-header")), "work-week-header");
  assert.equal(getRequestedSettingsSection(new URLSearchParams("")), "");
  assert.equal(getRequestedSettingsSection(undefined), "");
});
