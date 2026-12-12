import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseReportQuestions } from "../src/Pages/components/review/reportQuestions.js";
import { CLARIFY_INSTRUCTION, formatClarificationAnswers } from "../server/lib/aiInstructions.mjs";

describe("report follow-up questions", () => {
  it("reads the numbered questions after the Questions for you line", () => {
    const text = "## Q4 PWB Self-Assessment\n\nI shipped DEMO-110.\n\n---\n\n**Questions for you**\n1. What changed for users after DEMO-110 shipped?\n2) Who used the release checklist from **DEMO-112**?\n\nThanks";
    assert.deepEqual(parseReportQuestions(text), [
      "What changed for users after DEMO-110 shipped?",
      "Who used the release checklist from DEMO-112?",
    ]);
  });

  it("returns nothing when the draft has no questions", () => {
    assert.deepEqual(parseReportQuestions("## Report\n\n1. A numbered point"), []);
    assert.deepEqual(parseReportQuestions(""), []);
  });

  it("asks only for missing information, at the end, under a fixed heading", () => {
    assert.match(CLARIFY_INSTRUCTION, /\*\*Questions for you\*\*/);
    assert.match(CLARIFY_INSTRUCTION, /1 to 3 short, specific questions/);
    assert.match(CLARIFY_INSTRUCTION, /leave this section out/);
  });

  it("formats answered questions as my own statements and drops blanks", () => {
    const result = formatClarificationAnswers([
      { question: "What changed after DEMO-110?", answer: "Support tickets about filters dropped to zero." },
      { question: "Skipped?", answer: "   " },
      { question: "", answer: "orphan" },
    ]);
    assert.equal(result.count, 1);
    assert.match(result.context, /^## My answers to your questions\n1\. Q: What changed after DEMO-110\?\n   A: Support tickets about filters dropped to zero\./);
    assert.match(result.instruction, /first-hand statements/);
    assert.equal(formatClarificationAnswers([]), null);
    assert.equal(formatClarificationAnswers("nope"), null);
  });
});

describe("anything else to add", () => {
  it("formats added notes as my own statements, newest five, blanks dropped", async () => {
    const { formatAddedNotes } = await import("../server/lib/aiInstructions.mjs");
    const result = formatAddedNotes(["  ", "One", "Two\nlines", "3", "4", "5", "6"]);
    assert.equal(result.count, 5);
    assert.match(result.context, /^## Things I want to add or point out\n- Two lines\n- 3/);
    assert.doesNotMatch(result.context, /- One/);
    assert.match(result.instruction, /first-hand statements/);
    assert.equal(formatAddedNotes([]), null);
  });
});
