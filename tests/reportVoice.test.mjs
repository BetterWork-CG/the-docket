import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildOneOnOneSystemPrompt,
  buildPwbSystemPrompt,
  buildReportShapeSection,
  HUMAN_VOICE_RULES,
  normalizePwbAudience,
  normalizeReportTone,
  PWB_PERIODS,
} from "../server/lib/aiInstructions.mjs";

describe("PWB reader, tone and human voice", () => {
  it("adds the plain-voice rules to PWB Review and 1:1 Prep", () => {
    const pwb = buildPwbSystemPrompt({ label: "X", period: PWB_PERIODS.QUARTERLY, userGoals: "", companyGoals: "" });
    const oneOnOne = buildOneOnOneSystemPrompt({ label: "X", userGoals: "", companyGoals: "" });
    for (const prompt of [pwb, oneOnOne]) {
      assert.ok(prompt.includes(HUMAN_VOICE_RULES));
      assert.match(prompt, /spearheaded, leveraged/);
      assert.match(prompt, /No em dashes/);
    }
    assert.doesNotMatch(pwb, /formal review conversation, not casual notes/);
  });

  it("adds reader and tone guidance only when chosen", () => {
    assert.equal(buildReportShapeSection({ pwbAudience: "manager", tone: "professional" }), "");
    const tech = buildReportShapeSection({ pwbAudience: "technical", tone: "conversational" });
    assert.match(tech, /Reader: a technical audience/);
    assert.match(tech, /Tone: conversational/);
    assert.match(tech, /follow the reader and tone settings/);
    assert.match(buildReportShapeSection({ pwbAudience: "executive" }), /Reader: an executive/);
    assert.match(buildReportShapeSection({ pwbAudience: "peer" }), /Reader: peers and teammates/);
    assert.match(buildReportShapeSection({ tone: "polished" }), /very professional and polished/);
  });

  it("falls back to manager and professional for unknown values", () => {
    assert.equal(normalizePwbAudience("board"), "manager");
    assert.equal(normalizePwbAudience("executive"), "executive");
    assert.equal(normalizeReportTone("snarky"), "professional");
    assert.equal(normalizeReportTone("conversational"), "conversational");
  });
});
