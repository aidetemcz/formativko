import { webHandler } from "./_lib/handler.js";
import { BadRequest, errorResponse, field, json, requireUser } from "./_lib/http.js";
import { structuredCompletion } from "./_lib/llm.js";
import { isScaleCode, levelCodes } from "../src/constants/scales.js";
import { cleanTaxonomy, criteriaPrompt, criteriaSchema, gradeFromClassName, type CriteriaOutput } from "./_lib/prompts.js";

/**
 * Assistants 02 and 03 in one structured answer (metodologie/asistenti): three
 * criteria derived from the goal's process, each for the teacher and for the
 * pupils, with the pupils' J/Č/T/Ú sentences, plus the goal's level, process
 * and dimension and warnings (goal not observable, several processes, a
 * criterion about behaviour).
 *
 * SVP variants are produced only for needs the teacher ticked for this call,
 * and the SVP knowledge file is attached only then.
 */
export const config = { maxDuration: 60 };

export default webHandler(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return json(null);
  try {
    await requireUser(req);
    const body = await req.json();

    const goal = field(body.goal) || [field(body.goalTitle), field(body.goalDescription)].filter(Boolean).join(" ");
    if (!goal) throw new BadRequest("Chybí výukový cíl.");

    const svpNeeds = Array.isArray(body.svpNeeds)
      ? body.svpNeeds.map((n: unknown) => field(n, 300)).filter(Boolean).slice(0, 5)
      : [];

    const level = Number(body.level);
    // The lesson's scale (Vysvědčení JINAK: J–Č–T–Ú, Eduvia: D–Z).
    const scale = isScaleCode(body.scale) ? body.scale : "jctu";
    const { system, user } = criteriaPrompt({
      scale,
      goal,
      grade: field(body.grade, 100) || gradeFromClassName(field(body.className, 100)),
      subject: field(body.subject, 200),
      notes: field(body.notes),
      svpNeeds,
      level: level >= 1 && level <= 6 ? level : null,
      process: field(body.process, 50) || null,
      dimension: field(body.dimension, 50) || null,
      successCriterion: field(body.successCriterion, 1000) || null,
    });
    const result = await structuredCompletion<CriteriaOutput>({ system, user, schema: criteriaSchema(scale) });

    const criteria = (result.criteria ?? [])
      .filter((c) => c.teacher?.trim())
      // One lesson, one criterion with one scale (teacher's decision 7. 12. 2026).
      .slice(0, 1)
      .map((c) => ({
        ...c,
        // Only the steps of this scale, so the database check always holds.
        scale: Object.fromEntries(levelCodes(scale).map((code) => [code, (c.scale?.[code] ?? "").trim()])),
        behaviour: !!c.behaviour,
        svp_variants: svpNeeds.length > 0 ? c.svp_variants ?? [] : [],
      }));
    if (criteria.length === 0) throw new Error("AI returned no criteria");
    const a = result.analysis ?? { level: null, process: null, dimension: null };
    return json({
      scale,
      criteria,
      analysis: cleanTaxonomy(a.level, a.process, a.dimension),
      warnings: (result.warnings ?? []).filter(Boolean),
    });
  } catch (e) {
    return errorResponse(e, "generate-criteria");
  }
});
