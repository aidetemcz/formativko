/**
 * The methodology prompts against the real model, on the samples from
 * metodologie/. Skipped unless both are set:
 *   OPENAI_API_KEY=… RUN_LIVE_AI=1 npx vitest run api/_lib/methodology.live.test.ts
 * and for Gemini (Vertex AI in the EU), with its variables set:
 *   LLM_PROVIDER=gemini RUN_LIVE_AI=1 npx vitest run api/_lib/methodology.live.test.ts
 * It costs a few cents; run it after changing a prompt.
 */
import { describe, expect, it } from "vitest";
import { structuredCompletion } from "./llm.js";
import {
  CRITERIA_SCHEMA,
  GOAL_CHECK_SCHEMA,
  GOAL_SCHEMA,
  cleanTaxonomy,
  criteriaPrompt,
  goalCheckPrompt,
  goalPrompt,
  type CriteriaOutput,
  type GoalCheckOutput,
  type GoalOutput,
} from "./prompts.js";
import { runReview } from "./review.js";
import { findStyleIssues } from "./style-guide.js";
import {
  SAMPLE_CRITERIA_INPUT,
  SAMPLE_FLAWED_EVALUATION,
  SAMPLE_GOAL_INPUT,
  SAMPLE_GOOD_EVALUATION,
  SAMPLE_GRADATION_INPUT,
} from "./methodology-samples.js";

const configured =
  process.env.LLM_PROVIDER === "gemini"
    ? !!(process.env.GEMINI_MODEL && process.env.GOOGLE_CLOUD_PROJECT && process.env.GOOGLE_SERVICE_ACCOUNT_KEY)
    : !!process.env.OPENAI_API_KEY;
const live = process.env.RUN_LIVE_AI === "1" && configured;

describe.skipIf(!live)("methodology prompts on the live model", () => {
  it("01 · fotosyntéza: goals by the New Taxonomy, each with a pupil version and two contexts", async () => {
    const out = await structuredCompletion<GoalOutput>({ ...goalPrompt(SAMPLE_GOAL_INPUT), schema: GOAL_SCHEMA });
    expect(out.goals.length).toBeGreaterThanOrEqual(3);
    for (const g of out.goals) {
      expect(g.teacher).toMatch(/^Žák /);
      expect(g.pupil).not.toMatch(/^(Učím se|Dnes se učím|Umím|Zvládnu)/);
      expect(cleanTaxonomy(g.level, g.process, g.dimension).process).not.toBeNull();
      expect(g.contexts).toHaveLength(2);
      expect(g.success_criterion.length).toBeGreaterThan(10);
      expect(findStyleIssues(g.teacher + " " + g.pupil)).toEqual([]);
    }
  }, 60_000);

  it("01 · flags a goal that cannot be observed", async () => {
    const out = await structuredCompletion<GoalCheckOutput>({
      ...goalCheckPrompt({ goal: "Žák dokáže pochopit, jak funguje internet.", subject: "Informatika", grade: "6. ročník" }),
      schema: GOAL_CHECK_SCHEMA,
    });
    expect(out.verdict).not.toBe("bez-uprav");
    expect(out.suggestions.length).toBeGreaterThan(0);
  }, 60_000);

  it("02 + 03 · Afrika: three criteria on the goal's process with a four-step scale, without 'umím'", async () => {
    const out = await structuredCompletion<CriteriaOutput>({ ...criteriaPrompt(SAMPLE_CRITERIA_INPUT), schema: CRITERIA_SCHEMA });
    expect(out.criteria).toHaveLength(3);
    expect(out.analysis.level).toBe(3);
    for (const c of out.criteria) {
      expect(Object.keys(c.scale).sort()).toEqual(["C", "J", "T", "U"]);
      const pupilText = [c.pupil, ...Object.values(c.scale)].join(" ");
      expect(findStyleIssues(pupilText)).toEqual([]);
    }
  }, 60_000);

  it("03 · měkké hlásky: the gradation stays with the same performance", async () => {
    const out = await structuredCompletion<CriteriaOutput>({ ...criteriaPrompt(SAMPLE_GRADATION_INPUT), schema: CRITERIA_SCHEMA });
    expect(out.criteria).toHaveLength(3);
    for (const c of out.criteria) expect(c.scale.J).toMatch(/zatím|ještě/i);
  }, 60_000);

  it("05 · has little to say about the methodology's own sample", async () => {
    const review = await runReview({ text: SAMPLE_GOOD_EVALUATION, grade: "2. ročník", mode: "feedback" });
    expect(review.comments.length).toBeLessThanOrEqual(2);
  }, 60_000);

  it("05 · comments on a text that breaks the rules, without rewriting it", async () => {
    const review = await runReview({ text: SAMPLE_FLAWED_EVALUATION, grade: "2. ročník", mode: "certificate" });
    expect(review.comments.length).toBeGreaterThan(0);
    expect(review.comments.length).toBeLessThanOrEqual(4);
    expect(review.style_issues.length).toBeGreaterThan(0);
  }, 60_000);
});
