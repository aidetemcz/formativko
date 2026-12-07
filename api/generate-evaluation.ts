import { createClient } from "@supabase/supabase-js";
import { webHandler } from "./_lib/handler.js";
import { BadRequest, errorResponse, json, requireUser } from "./_lib/http.js";
import { structuredCompletion } from "./_lib/llm.js";
import { EVALUATION_SCHEMA, evaluationPrompt, type EvaluationMode, type EvaluationOutput } from "./_lib/prompts.js";
import { runReview } from "./_lib/review.js";
import { buildEvaluationInput } from "./_lib/evaluation-input.js";
import { depseudonymize } from "../src/lib/pseudonym.js";

/**
 * Step 4 of the methodology: the written evaluation (metodologie/prompty/04),
 * checked straight away by the Rádce (prompt 05).
 *
 * - Two modes (zadání kap. 2.1): running feedback carries next steps; text for
 *   the school report keeps them out of the text and returns them apart.
 * - Input: the pupil's J/Č/T/Ú levels per criterion and the proofs of
 *   learning. Each sentence of the answer names what it is based on.
 * - The model never sees a pupil's real name: the prompt carries the nickname,
 *   every known name in notes and earlier texts is pseudonymised, and the
 *   nickname in the answer is turned back into the first name here. SVP
 *   details are included only when the teacher ticked them for this call.
 */
export const config = { maxDuration: 60 };

/** Old evaluation types of the generator form → the two modes of the brief. */
export function modeFor(evalType: unknown, mode: unknown): EvaluationMode {
  if (mode === "certificate" || mode === "feedback") return mode;
  return evalType === "vysvedceni" ? "certificate" : "feedback";
}

export default webHandler(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return json(null);

  try {
    const user = await requireUser(req);
    const body = await req.json();
    const { studentId, evalType } = body;
    if (!studentId) throw new BadRequest("Chybí žák.");
    const mode = modeFor(evalType, body.mode);

    const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
    const material = await buildEvaluationInput(supabase, user.id, body, mode);
    if (!material) return json({ text: "", noProofs: true, proofCount: 0, sourceProofs: [], sentences: [] });
    const { input, refs, proofs, pupil } = material;

    const { system, user: userPrompt } = evaluationPrompt(input);
    const result = await structuredCompletion<EvaluationOutput>({ system, user: userPrompt, schema: EVALUATION_SCHEMA });

    const rawSentences = (result.sentences ?? []).filter((s) => s.text?.trim());
    const rawText = rawSentences.map((s) => s.text.trim()).join(" ");

    // The Rádce reads the draft while it still carries the nickname.
    const review = await runReview({ text: rawText, grade: input.grade, mode }).catch((e) => {
      console.error("Rádce failed, returning the draft without comments:", e);
      return null;
    });

    const back = (s: string) => depseudonymize(s, pupil);
    const sentences = rawSentences.map((s) => {
      const cited = (s.sources ?? []).map((r) => refs.get(r.trim())).filter(Boolean);
      return {
        text: back(s.text.trim()),
        proofIds: cited.map((c) => c!.proofId).filter(Boolean),
        assessmentIds: cited.map((c) => c!.assessmentId).filter(Boolean),
      };
    });

    return json({
      text: back(rawText),
      mode,
      noProofs: false,
      proofCount: proofs.length,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      sourceProofs: proofs.map((p: any) => ({ id: p.id, title: p.title, type: p.type, date: p.date })),
      sentences,
      recommendationsOutside: mode === "certificate" ? (result.recommendations_outside ?? []).map(back) : [],
      toVerify: (result.to_verify ?? []).filter(Boolean).map(back),
      review: review && {
        comments: review.comments.map(back),
        went_well: review.went_well.map(back),
        language_errors: review.language_errors.map((e) => ({ wrong: back(e.wrong), fix: back(e.fix), why: e.why })),
        offers: review.offers,
        style_issues: review.style_issues,
      },
    });
  } catch (e) {
    return errorResponse(e, "generate-evaluation");
  }
});
