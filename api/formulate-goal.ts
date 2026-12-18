import { webHandler } from "./_lib/handler.js";
import { BadRequest, errorResponse, field, json, requireUser } from "./_lib/http.js";
import { structuredCompletion } from "./_lib/llm.js";
import { rvpStageOf, searchRvp } from "./_lib/mapa.js";
import {
  GOAL_CHECK_SCHEMA,
  GOAL_SCHEMA,
  cleanTaxonomy,
  goalCheckPrompt,
  goalPrompt,
  gradeFromClassName,
  RVP_PICK_SCHEMA,
  rvpPickPrompt,
  type RvpPickOutput,
  type GoalCheckOutput,
  type GoalOutput,
} from "./_lib/prompts.js";

/**
 * Assistant 01 (metodologie/asistenti/01): the lesson goal by the New
 * Taxonomy. Two modes:
 * - default: up to three variants, each with the goal for the teacher and for
 *   the pupils (1st person, observable verb, never „Učím se…“), level, process and dimension, two learning
 *   contexts, a success criterion and the competences it develops;
 * - `mode: "check"`: the teacher's own goal is placed on the taxonomy and,
 *   if needed, rewritten by the Key's checklist;
 * - `mode: "lesson"`: a lesson worked out in the chat is being saved; the
 *   function first picks the RVP ZV 2025 outcome the lesson develops most
 *   (from the subject's list, verbatim with its code) and then writes the
 *   goal with the lesson as its learning context.
 */
export const config = { maxDuration: 60 };

export default webHandler(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return json(null);
  try {
    await requireUser(req);
    const body = await req.json();
    const subject = field(body.subject, 200);
    const grade = field(body.grade, 100) || gradeFromClassName(field(body.className, 100));

    if (body.mode === "check") {
      const goal = field(body.goal, 1000);
      if (!goal) throw new BadRequest("Napište cíl, který chcete zkontrolovat.");
      const { system, user } = goalCheckPrompt({ goal, subject, grade });
      const r = await structuredCompletion<GoalCheckOutput>({ system, user, schema: GOAL_CHECK_SCHEMA, temperature: 0.2 });
      return json({
        ...cleanTaxonomy(r.level, r.process, r.dimension),
        estimate: !!r.estimate,
        verdict: ["bez-uprav", "upravit", "rozdelit"].includes(r.verdict) ? r.verdict : "upravit",
        issues: (r.issues ?? []).filter(Boolean),
        suggestions: (r.suggestions ?? [])
          .filter((s) => s.teacher?.trim())
          .slice(0, 4)
          .map((s) => ({ teacher: s.teacher.trim(), pupil: (s.pupil ?? "").trim(), ...cleanTaxonomy(s.level, s.process, s.dimension) })),
        note: (r.note ?? "").trim(),
      });
    }

    // The RVP ZV 2025 outcome the lesson moves pupils towards, verbatim with
    // its code, or "" when the subject has no outcomes or none fits.
    const pickRvp = async (lesson: string) => {
      const found = await searchRvp({ subject: subject || null, stage: rvpStageOf(grade), limit: 120 }).catch(() => null);
      if (!found?.subject || !found.outcomes.length) return "";
      const { system, user } = rvpPickPrompt({ lesson, subject: found.subject.name, grade, outcomes: found.outcomes });
      const pick = await structuredCompletion<RvpPickOutput>({ system, user, schema: RVP_PICK_SCHEMA, temperature: 0.2 });
      const outcome = found.outcomes.find((o) => o.code === (pick.code ?? "").trim());
      return outcome ? `${outcome.code} ${outcome.text}` : "";
    };

    // The outcome for a lesson worked out from an idea (teacher's decision 9. 12. 2026).
    let pickedOutcome = "";
    if (body.mode === "lesson") {
      const lesson = field(body.lesson, 8000);
      if (!lesson) throw new BadRequest("Chybí popis lekce.");
      pickedOutcome = await pickRvp(lesson);
      body.rvpOutcome = pickedOutcome;
      body.context = `Lekce, ke které se cíl píše (činnosti patří do kontextu učení, ne do formulace cíle):\n${lesson}`;
    } else if (body.mode === "rvp") {
      // Only the outcome, for lessons that already have a goal (the plan's "Doplnit výstupy z RVP").
      const lesson = field(body.lesson, 8000);
      if (!lesson) throw new BadRequest("Chybí popis lekce.");
      return json({ rvpOutcome: await pickRvp(lesson) });
    } else if (body.pickRvp && !field(body.rvpOutcome) && (field(body.rvpContext, 8000) || field(body.context, 9000))) {
      // The outcome was left empty (goal editor, lessons from a plan): Tiny picks it
      // from RVP (teacher's decision 18. 12. 2026); a failed pick only leaves it empty.
      pickedOutcome = await pickRvp(field(body.rvpContext, 8000) || field(body.context, 9000)).catch(() => "");
      body.rvpOutcome = pickedOutcome;
    }

    const level = Number(body.level);
    const input = {
      subject,
      grade,
      rvpOutcome: field(body.rvpOutcome),
      // `rawGoal` is how the old goal editor names the teacher's own wording.
      context: field(body.context, 9000) || field(body.rawGoal),
      competences: field(body.competences, 1000),
      action: field(body.action, 500),
      level: level >= 1 && level <= 6 ? level : null,
    };
    if (!input.context && !input.rvpOutcome) {
      throw new BadRequest("Napište, čeho se má cíl týkat, nebo vložte výstup z RVP.");
    }

    const { system, user } = goalPrompt(input);
    const result = await structuredCompletion<GoalOutput>({ system, user, schema: GOAL_SCHEMA });
    const goals = (result.goals ?? [])
      .filter((g) => g.teacher?.trim())
      .slice(0, 3)
      .map((g) => ({
        teacher: g.teacher.trim(),
        pupil: (g.pupil ?? "").trim(),
        ...cleanTaxonomy(g.level, g.process, g.dimension),
        contexts: (g.contexts ?? []).filter(Boolean).slice(0, 3),
        success_criterion: (g.success_criterion ?? "").trim(),
        competences: (g.competences ?? []).filter((c) => c?.name?.trim()),
        why: (g.why ?? "").trim(),
      }));
    if (goals.length === 0) throw new Error("AI returned no goal");
    return json({ goals, rvpOutcome: pickedOutcome });
  } catch (e) {
    return errorResponse(e, "formulate-goal");
  }
});
