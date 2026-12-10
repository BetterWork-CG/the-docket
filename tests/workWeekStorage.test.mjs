import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_JQLS,
  DEFAULT_JQL_COUNT,
  DEFAULT_JQL_LABELS,
  DEFAULT_JQL_SHARED_PROGRAM_IDS,
  MAX_JQL_SLOTS,
  SUGGESTED_JQLS,
  getConfiguredJqlSlotIndexes,
  getJqlSlotEditorIndexes,
  normalizeJqlCount,
  normalizeJqlSlotValues,
  buildSharedProgramJql,
  buildSharedProgramJqlWithDescendants,
  shouldReplaceSlotQueryForSharedProgram,
} from "../src/utils/workWeekStorage.js";

describe("buildSharedProgramJql", () => {
  it("builds parent-or-key JQL from epic roots", () => {
    assert.equal(
      buildSharedProgramJql(["PROJ-23957", "proj-18520"]),
      "(parent in (PROJ-23957, PROJ-18520) OR key in (PROJ-23957, PROJ-18520)) ORDER BY updated DESC"
    );
  });

  it("returns empty string when there are no roots", () => {
    assert.equal(buildSharedProgramJql([]), "");
  });
});

describe("buildSharedProgramJqlWithDescendants", () => {
  it("adds a parent-in clause for direct children so their subtasks are reachable too", () => {
    assert.equal(
      buildSharedProgramJqlWithDescendants(["PROJ-23957"], ["PROJ-23958", "proj-23993"]),
      "(parent in (PROJ-23957) OR key in (PROJ-23957) OR parent in (PROJ-23958, PROJ-23993)) ORDER BY updated DESC"
    );
  });

  it("falls back to the direct-children-only JQL when no child keys are known", () => {
    assert.equal(
      buildSharedProgramJqlWithDescendants(["PROJ-23957"], []),
      "(parent in (PROJ-23957) OR key in (PROJ-23957)) ORDER BY updated DESC"
    );
  });

  it("returns empty string when there are no epic roots, regardless of child keys", () => {
    assert.equal(buildSharedProgramJqlWithDescendants([], ["PROJ-1"]), "");
  });

  it("dedupes and uppercases child keys", () => {
    assert.equal(
      buildSharedProgramJqlWithDescendants(["PROJ-1"], ["proj-2", "PROJ-2", "PROJ-3"]),
      "(parent in (PROJ-1) OR key in (PROJ-1) OR parent in (PROJ-2, PROJ-3)) ORDER BY updated DESC"
    );
  });
});

describe("shouldReplaceSlotQueryForSharedProgram", () => {
  it("replaces default slot 0 query and label", () => {
    const result = shouldReplaceSlotQueryForSharedProgram({
      jql: DEFAULT_JQLS[0],
      label: DEFAULT_JQL_LABELS[0],
      index: 0,
    });
    assert.equal(result.replaceJql, true);
    assert.equal(result.replaceLabel, true);
  });

  it("keeps a custom preset query", () => {
    const result = shouldReplaceSlotQueryForSharedProgram({
      jql: "parent = PROJ-1",
      label: "Custom",
      index: 0,
    });
    assert.equal(result.replaceJql, false);
    assert.equal(result.replaceLabel, false);
  });

  it("replaces the previous program query when switching programs", () => {
    const previous = buildSharedProgramJql(["PROJ-23957"]);
    const result = shouldReplaceSlotQueryForSharedProgram({
      jql: previous,
      label: "NORA",
      index: 0,
      previousGeneratedJql: previous,
      previousLabel: "NORA",
    });
    assert.equal(result.replaceJql, true);
    assert.equal(result.replaceLabel, true);
  });
});


import * as siteStore from "../src/utils/siteContextStore.js";

it("unscoped unknown-origin notes are never adopted", () => {
  const values = new Map([["workWeekTasksJiraNotes", '{"SAME-1":"private"}']]);
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) };
  siteStore.setSiteContext({ instanceId: "a", generation: "1" });
  assert.equal(siteStore.readSiteStorage(storage, "workWeekTasksJiraNotes"), null);
  assert.equal(values.get("workWeekTasksJiraNotes"), '{"SAME-1":"private"}');
  assert.ok(siteStore.getSiteRecoveryNotice());
});

it("a failed report storage write preserves its actual unscoped legacy source", async (t) => {
  const key = "taskManagerPersistedDashboardReport";
  const values = new Map([[key, '{"report":"recoverable report"}']]);
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: () => { throw new Error("quota"); }, removeItem: (key) => values.delete(key) };
  const originalWindow = globalThis.window;
  globalThis.window = { localStorage: storage };
  const originalWarn = console.warn;
  console.warn = () => {};
  t.after(() => { globalThis.window = originalWindow; console.warn = originalWarn; });
  const { saveDashboardReportState, loadDashboardReportState } = await import("../src/utils/pageReportPersistence.js");
  siteStore.setSiteContext({ instanceId: "a", generation: "1" });
  saveDashboardReportState({ report: "new report" });
  assert.equal(values.get(key), '{"report":"recoverable report"}');
  assert.equal(loadDashboardReportState(), null);
});

describe("JQL slot defaults", () => {
  it("allows up to 10 optional JQL slots", () => {
    assert.equal(MAX_JQL_SLOTS, 10);
    assert.equal(normalizeJqlCount(10), 10);
    assert.equal(normalizeJqlCount(25), 10);
    assert.equal(normalizeJqlCount(0), 1);
    assert.equal(DEFAULT_JQLS.length, 10);
    assert.equal(DEFAULT_JQL_LABELS.length, 10);
    assert.equal(DEFAULT_JQL_SHARED_PROGRAM_IDS.length, 10);
  });

  it("defaults to my open issues and my issues this year, including handed-off ones", () => {
    assert.equal(DEFAULT_JQL_COUNT, 2);
    assert.deepEqual(getConfiguredJqlSlotIndexes(DEFAULT_JQLS, DEFAULT_JQL_LABELS), [0, 1]);
    assert.equal(DEFAULT_JQL_LABELS[0], "My Open Issues");
    assert.match(DEFAULT_JQLS[0], /assignee = currentUser\(\) AND statusCategory != Done/);
    assert.equal(DEFAULT_JQL_LABELS[1], "My Issues This Year");
    assert.match(DEFAULT_JQLS[1], /assignee WAS currentUser\(\) DURING \(startOfYear\(\), now\(\)\)/);
  });

  it("keeps stored slots and pads new slots with defaults", () => {
    const stored = ["a", "b", "c", "d", "e"];
    const result = normalizeJqlSlotValues(stored, DEFAULT_JQLS);
    assert.equal(result.length, 10);
    assert.deepEqual(result.slice(0, 5), stored);
    assert.deepEqual(result.slice(5), ["", "", "", "", ""]);
  });

  it("offers a trailing editor row until all 10 slots are configured", () => {
    const jqls = Array.from({ length: 10 }, (_, i) => (i < 9 ? `key = P-${i}` : ""));
    const labels = Array.from({ length: 10 }, (_, i) => (i < 9 ? `L${i}` : ""));
    assert.deepEqual(getJqlSlotEditorIndexes(jqls, labels), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });
});

describe("Flow report JQL suggestions", () => {
  it("suggests the same two queries The Docket uses as defaults", () => {
    assert.deepEqual(SUGGESTED_JQLS.map((s) => s.label), DEFAULT_JQL_LABELS.slice(0, 2));
    assert.deepEqual(SUGGESTED_JQLS.map((s) => s.jql), DEFAULT_JQLS.slice(0, 2));
    for (const s of SUGGESTED_JQLS) assert.ok(s.id && s.description);
  });
});
