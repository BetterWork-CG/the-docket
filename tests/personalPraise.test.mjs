import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openTodoDatabase } from "../server/db/todoDatabase.mjs";
import { createGoal, deleteGoal } from "../server/lib/personalGoals.mjs";
import {
  createPraise,
  createPraiseType,
  deleteOrArchivePraiseType,
  deletePraise,
  formatPraiseText,
  listPraise,
  listPraiseTypes,
  updatePraise,
  updatePraiseType,
} from "../server/lib/personalPraise.mjs";

const withDb = (run) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "praise-"));
  const db = openTodoDatabase(dir);
  try { return run(db); } finally { db.close(); fs.rmSync(dir, { recursive: true, force: true }); }
};

test("default praise types are seeded once and are generic", () => withDb((db) => {
  const names = listPraiseTypes(db).map((type) => type.name);
  assert.deepEqual(names, ["Praise email", "Chat or Teams message", "Feedback", "Recognition award", "Other"]);
}));

test("praise round-trips with date received, type, goal and link", () => withDb((db) => {
  const [email] = listPraiseTypes(db);
  const goal = createGoal(db, { title: "Improve release quality" });
  const entry = createPraise(db, { receivedDate: "2027-03-04", typeId: email.id, fromName: "Sam", text: "Thanks for the smooth release!", link: "abc-9", goalId: goal.id });
  assert.equal(entry.typeName, "Praise email");
  assert.equal(entry.goalTitle, "Improve release quality");
  assert.equal(entry.link, "ABC-9");
  const updated = updatePraise(db, entry.id, { receivedDate: "2027-03-05", link: "https://example.test/msg/1" });
  assert.equal(updated.receivedDate, "2027-03-05");
  assert.equal(updated.text, entry.text);
  assert.equal(listPraise(db, { from: "2027-03-05", to: "2027-03-05" }).length, 1);
  assert.equal(listPraise(db, { to: "2027-03-04" }).length, 0);
  assert.equal(listPraise(db, { goalId: goal.id }).length, 1);
  deleteGoal(db, goal.id);
  assert.equal(listPraise(db)[0].goalId, null);
  deletePraise(db, entry.id);
  assert.equal(listPraise(db).length, 0);
}));

test("praise validation needs a date received, type and text", () => withDb((db) => {
  const [type] = listPraiseTypes(db);
  assert.throws(() => createPraise(db, { typeId: type.id, text: "x" }), /Date received is required/);
  assert.throws(() => createPraise(db, { receivedDate: "2027-01-01", text: "x" }), /Choose a type/);
  assert.throws(() => createPraise(db, { receivedDate: "2027-01-01", typeId: type.id, text: " " }), /what was said/);
  assert.throws(() => createPraise(db, { receivedDate: "2027-01-01", typeId: type.id, text: "x", link: "javascript:alert(1)" }), /https/);
  assert.throws(() => createPraise(db, { receivedDate: "2027-01-01", typeId: type.id, text: "x", link: "not a link" }), /web address/);
  assert.throws(() => createPraise(db, { receivedDate: "2027-01-01", typeId: 999, text: "x" }), /no longer exists/);
  assert.throws(() => createPraise(db, { receivedDate: "2027-01-01", typeId: type.id, text: "x", goalId: 999 }), /no longer exists/);
}));

test("types can be added, renamed, and archived when used", () => withDb((db) => {
  const award = createPraiseType(db, { name: "Team shout-out" });
  assert.throws(() => createPraiseType(db, { name: "team SHOUT-out" }), /already exists/);
  assert.equal(updatePraiseType(db, award.id, { name: "Shout-out" }).name, "Shout-out");
  createPraise(db, { receivedDate: "2027-01-01", typeId: award.id, text: "Nice work" });
  assert.equal(deleteOrArchivePraiseType(db, award.id), "archived");
  assert.ok(!listPraiseTypes(db).some((type) => type.id === award.id));
  assert.equal(listPraise(db)[0].typeName, "Shout-out");
  const unused = createPraiseType(db, { name: "Unused" });
  assert.equal(deleteOrArchivePraiseType(db, unused.id), "deleted");
}));

test("praise text quotes oldest first with source, goal and link", () => {
  const text = formatPraiseText([
    { id: 2, receivedDate: "2027-03-02", typeName: "Feedback", fromName: "", text: "Clear\nhandoff notes", link: "", goalTitle: "" },
    { id: 1, receivedDate: "2027-03-01", typeName: "Praise email", fromName: "Sam", text: "Great release", link: "ABC-9", goalTitle: "Quality" },
  ], { from: "2027-03-01", to: "2027-03-31" });
  assert.match(text, /Received from 2027-03-01 to 2027-03-31/);
  assert.match(text, /- 2027-03-01, Praise email from Sam \[goal: Quality\]: "Great release" \(ABC-9\)\n- 2027-03-02, Feedback: "Clear handoff notes"/);
  assert.match(formatPraiseText([]), /None logged in this range/);
});
