import { test } from "node:test";
import assert from "node:assert/strict";
import { isShownOnTaskManagement, progressPercent, statusTone } from "../src/utils/trackerView.js";

test("unsaved and pre-upgrade to-dos count as shown on Task Management", () => {
  assert.equal(isShownOnTaskManagement({ id: null, text: "" }), true);
  assert.equal(isShownOnTaskManagement({ id: 4 }), true);
  assert.equal(isShownOnTaskManagement({ id: 4, showOnTaskManagement: true }), true);
  assert.equal(isShownOnTaskManagement({ id: 4, showOnTaskManagement: false }), false);
});

test("progress percent is clamped and safe without a goal", () => {
  assert.equal(progressPercent({ hasGoal: true, goalAmount: 40, periodTotal: 12 }), 30);
  assert.equal(progressPercent({ hasGoal: true, goalAmount: 40, periodTotal: 80 }), 100);
  assert.equal(progressPercent({ hasGoal: false }), 0);
  assert.equal(statusTone("behind"), "warn");
  assert.equal(statusTone("none"), "neutral");
});
