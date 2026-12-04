import { webHandler } from "./_lib/handler.js";
import { BadRequest, errorResponse, field, json, requireUser } from "./_lib/http.js";
import { structuredCompletion } from "./_lib/llm.js";
import {
  FLOW_MODELS,
  LESSON_FLOW_SCHEMA,
  gradeFromClassName,
  lessonFlowPrompt,
  type LessonFlowOutput,
} from "./_lib/prompts.js";

/**
 * Assistant 06: the course of one lesson (E-U-R, 5E or Merrill) from its goal
 * and criteria. Saves nothing; the client stores it in
 * `lessons.materials.lesson_flow`.
 */
export const config = { maxDuration: 60 };

export default webHandler(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return json(null);
  try {
    await requireUser(req);
    const body = await req.json();
    const goal = field(body.goal, 1000);
    if (!goal) throw new BadRequest("Lekce nemá cíl.");
    const criteria = (Array.isArray(body.criteria) ? body.criteria : [])
      .map((c: unknown) => field(c, 600))
      .filter(Boolean)
      .slice(0, 5);
    if (criteria.length === 0) throw new BadRequest("Lekce nemá kritéria.");
    const level = Number(body.level);
    const minutes = Number(body.minutes) === 90 ? 90 : 45;

    const { system, user } = lessonFlowPrompt({
      goal,
      level: level >= 1 && level <= 6 ? level : null,
      process: field(body.process, 50) || null,
      dimension: field(body.dimension, 50) || null,
      contexts: (Array.isArray(body.contexts) ? body.contexts : []).map((c: unknown) => field(c, 300)).filter(Boolean),
      criteria,
      subject: field(body.subject, 200),
      grade: field(body.grade, 100) || gradeFromClassName(field(body.className, 100)),
      minutes,
      concepts: field(body.concepts, 6000),
      textbook: field(body.textbook, 300),
      notes: field(body.notes, 1000),
    });
    const r = await structuredCompletion<LessonFlowOutput>({ system, user, schema: LESSON_FLOW_SCHEMA });

    const phases = (r.phases ?? [])
      .filter((p) => p.name?.trim())
      .map((p) => ({
        name: p.name.trim(),
        minutes: Math.max(1, Math.round(Number(p.minutes) || 0)),
        method: (p.method ?? "").trim(),
        teacher: (p.teacher ?? "").trim(),
        pupils: (p.pupils ?? "").trim(),
        level: p.level >= 1 && p.level <= 6 ? p.level : null,
        evidence: (p.evidence ?? [])
          .filter((e) => e.criterion >= 1 && e.criterion <= criteria.length && e.technique?.trim())
          .map((e) => ({ criterion: e.criterion, technique: e.technique.trim() })),
      }));
    if (phases.length === 0) throw new Error("AI returned no phases");

    return json({
      flow: {
        model: (FLOW_MODELS as readonly string[]).includes(r.model) ? r.model : "eur",
        why: (r.why ?? "").trim(),
        minutes,
        phases,
        materials: (r.materials ?? []).filter(Boolean),
        watch_out: (r.watch_out ?? []).filter((w) => w.misconception?.trim()),
        exit_ticket: (r.exit_ticket ?? "").trim(),
        merrill_check: (r.merrill_check ?? []).filter((m) => m.principle?.trim()),
      },
    });
  } catch (e) {
    return errorResponse(e, "lesson-flow");
  }
});
