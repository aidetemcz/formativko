import { createClient } from "@supabase/supabase-js";
import { webHandler } from "./_lib/handler.js";
import { BadRequest, errorResponse, field, json, requireUser } from "./_lib/http.js";
import { structuredCompletion } from "./_lib/llm.js";
import { JOURNEY_SUMMARY_SCHEMA, gradeFromClassName, journeySummaryPrompt } from "./_lib/prompts.js";
import { depseudonymize, pseudonymize, type PseudonymPerson } from "../src/lib/pseudonym.js";
import { getLevel, isMastered } from "../src/constants/scales.js";

/**
 * "Kde se posunout" (zadání v3 kap. 5.7): a short AI note for the teacher
 * from the pupil's levels on taught lessons of the pupil's classes. Under the
 * nickname; saves nothing (the client stores a draft in
 * student_journey_notes and the teacher approves it).
 */
export const config = { maxDuration: 60 };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

export default webHandler(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return json(null);
  try {
    const user = await requireUser(req);
    const body = await req.json();
    const studentId = field(body.studentId, 100);
    if (!studentId) throw new BadRequest("Chybí žák.");

    // Service role: every query is filtered by the teacher explicitly.
    const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
    const { data: student } = await db
      .from("students")
      .select("id, first_name, last_name, nickname")
      .eq("id", studentId)
      .eq("teacher_id", user.id)
      .maybeSingle();
    if (!student) throw new BadRequest("Žák nenalezen.");

    const [{ data: links }, { data: levels }, { data: people }] = await Promise.all([
      db.from("class_students").select("class_id, classes(name, grade)").eq("student_id", studentId),
      db.from("current_criterion_levels").select("criterion_id, source, level, level_scale").eq("student_id", studentId).eq("teacher_id", user.id),
      db.from("students").select("first_name, last_name, nickname").eq("teacher_id", user.id),
    ]);
    const classIds = (links ?? []).map((l: Row) => l.class_id);
    const { data: placements } = classIds.length
      ? await db
          .from("lesson_classes")
          .select("lessons(title, lesson_goals(educational_goals(mk_level, evaluation_criteria(id, teacher_text, description))))")
          .in("class_id", classIds)
          .eq("teacher_id", user.id)
          .eq("status", "taught")
      : { data: [] };

    const anon = (s: string) => pseudonymize(s ?? "", (people ?? []) as PseudonymPerson[]);
    const byCriterion = new Map<string, Row[]>();
    for (const l of levels ?? []) byCriterion.set(l.criterion_id, [...(byCriterion.get(l.criterion_id) ?? []), l]);
    const label = (l: Row | undefined) => {
      const info = l ? getLevel(l.level_scale, l.level) : undefined;
      return info ? `${info.letter} (${info.label.toLowerCase()})` : "";
    };

    const lines: string[] = [];
    let open = 0;
    for (const p of placements ?? []) {
      const goal = p.lessons?.lesson_goals?.[0]?.educational_goals;
      for (const c of goal?.evaluation_criteria ?? []) {
        const mine = byCriterion.get(c.id) ?? [];
        const teacher = mine.find((l) => l.source === "teacher");
        const self = mine.find((l) => l.source !== "teacher");
        if (!teacher) continue;
        if (!isMastered(teacher.level_scale, teacher.level)) open++;
        lines.push(
          `${anon(p.lessons.title)}${goal?.mk_level >= 5 ? ` (cíl na úrovni ${goal.mk_level})` : ""}: ${anon(c.teacher_text || c.description)} → ${label(teacher)}${self ? `, sebehodnocení ${label(self)}` : ""}`,
        );
      }
    }
    if (lines.length === 0) throw new BadRequest("Žák zatím nemá úrovně u probraných lekcí.");
    if (open === 0) return json({ text: "" });

    const { system, user: prompt } = journeySummaryPrompt({
      nickname: student.nickname,
      grade: gradeFromClassName(((links ?? [])[0] as Row)?.classes),
      levels: lines.slice(0, 80),
    });
    const r = await structuredCompletion<{ text: string }>({ system, user: prompt, schema: JOURNEY_SUMMARY_SCHEMA });
    return json({ text: depseudonymize((r.text ?? "").trim(), student as PseudonymPerson) });
  } catch (e) {
    return errorResponse(e, "journey-summary");
  }
});
