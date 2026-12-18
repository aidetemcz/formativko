import { createClient } from "@supabase/supabase-js";
import { webHandler } from "./_lib/handler.js";
import { BadRequest, errorResponse, field, json, requireUser } from "./_lib/http.js";
import { structuredCompletion } from "./_lib/llm.js";
import { gradeFromClassName, individualizePrompt, individualizeSchema, type IndividualizeOutput } from "./_lib/prompts.js";
import { KATALOG } from "./_data/katalog/snapshot.generated.js";
import { depseudonymize, pseudonymize, type PseudonymPerson } from "../src/lib/pseudonym.js";
import { isScaleCode, levelCodes, pupilSentence } from "../src/constants/scales.js";
import { hasNeeds, needsForAi, needsSupport, welcomesChallenge } from "../src/constants/supportNeeds.js";

/**
 * Individual goal and criteria for one pupil of a lesson (zadání v3 kap. 5.8):
 * pupils who need more support, welcome a challenge or have needs written
 * down in the profile (teacher's decision 11. 12. 2026; no Katalog PO groups). One pupil per
 * call, so a class never hits the function time limit. Saves nothing; the
 * client stores a draft in lesson_individualizations for the teacher to
 * approve.
 */
export const config = { maxDuration: 60 };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

export default webHandler(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return json(null);
  try {
    const user = await requireUser(req);
    const body = await req.json();
    const lessonId = field(body.lessonId, 100);
    const studentId = field(body.studentId, 100);
    if (!lessonId || !studentId) throw new BadRequest("Chybí lekce nebo žák.");

    // Service role: every query is filtered by the teacher explicitly.
    const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
    const [{ data: lesson }, { data: student }, { data: people }] = await Promise.all([
      db
        .from("lessons")
        .select(
          "id, title, subjects(name), lesson_classes(classes(name, grade)), lesson_goals(educational_goals(title, pupil_text, mk_level, mk_process, evaluation_criteria(id, teacher_text, pupil_text, description, scale, level_scale, position, sort_order)))",
        )
        .eq("id", lessonId)
        .eq("teacher_id", user.id)
        .maybeSingle(),
      db
        .from("students")
        .select("id, first_name, last_name, nickname, task_approach, needs_text, notes")
        .eq("id", studentId)
        .eq("teacher_id", user.id)
        .maybeSingle(),
      db.from("students").select("first_name, last_name, nickname").eq("teacher_id", user.id),
    ]);
    // The teacher's own note on this pupil for this lesson (lesson page), if any.
    const { data: own } = await db
      .from("lesson_individualizations")
      .select("teacher_note")
      .eq("lesson_id", lessonId)
      .eq("student_id", studentId)
      .eq("teacher_id", user.id)
      .maybeSingle();
    if (!lesson) throw new BadRequest("Lekce nenalezena.");
    if (!student) throw new BadRequest("Žák nenalezen.");
    // The profile no longer holds groups of the Katalog PO; the catalogue stays for @individualizace.
    const groups: string[] = [];
    if (!hasNeeds(student)) {
      throw new BadRequest("Individualizace je pro žáky, kteří potřebují větší podporu, vítají náročnější zadání nebo mají v profilu potřeby.");
    }

    const goal = (lesson as Row).lesson_goals?.[0]?.educational_goals;
    const criteria = [...(goal?.evaluation_criteria ?? [])].sort(
      (a: Row, b: Row) => (a.position ?? a.sort_order + 1) - (b.position ?? b.sort_order + 1),
    );
    if (!goal || criteria.length === 0) throw new BadRequest("Lekce potřebuje cíl a kritéria.");
    const scale = isScaleCode(criteria[0].level_scale) ? criteria[0].level_scale : "jctu";

    const anon = (s: string) => pseudonymize(s ?? "", (people ?? []) as PseudonymPerson[]);
    const { system, user: prompt } = individualizePrompt({
      nickname: student.nickname,
      grade: gradeFromClassName((lesson as Row).lesson_classes?.[0]?.classes),
      subject: (lesson as Row).subjects?.name ?? "",
      needs: needsForAi(student, anon),
      gifted: welcomesChallenge(student),
      support: needsSupport(student) || !!student.needs_text?.trim(),
      supportGroups: groups,
      goal: { teacher: anon(goal.title), pupil: anon(goal.pupil_text ?? ""), level: goal.mk_level, process: goal.mk_process },
      criteria: criteria.map((c: Row) => ({
        teacher: anon(c.teacher_text || c.description),
        pupil: anon(c.pupil_text ?? ""),
        scale: Object.fromEntries(levelCodes(scale).map((code) => [code, pupilSentence(scale, code, c.scale)])),
      })),
      scale,
      catalog: groups.map((g) => ({ group: g, title: KATALOG[g].nazev, overview: KATALOG[g].prehled, cards: KATALOG[g].cards })),
      notes: body.includeNotes === true && student.notes ? anon(student.notes) : undefined,
      lessonNote: own?.teacher_note ? anon(own.teacher_note) : undefined,
    });
    const r = await structuredCompletion<IndividualizeOutput>({ system, user: prompt, schema: individualizeSchema(scale) });

    const back = (s: string) => depseudonymize((s ?? "").trim(), student as PseudonymPerson);
    const known = new Set(groups.flatMap((g) => KATALOG[g].cards.map((c) => c.kod)));
    const draft = {
      goal_teacher: r.goal_change ? back(r.goal_teacher) : "",
      goal_pupil: r.goal_change ? back(r.goal_pupil) : "",
      goal_warning: back(r.goal_warning),
      criteria: (r.criteria ?? [])
        .filter((c) => c.number >= 1 && c.number <= criteria.length)
        .map((c) => ({
          criterion_id: criteria[c.number - 1].id,
          teacher_text: back(c.teacher),
          pupil_text: back(c.pupil),
          scale_texts: Object.fromEntries(levelCodes(scale).map((code) => [code, back(c.scale?.[code] ?? "")])),
          reason: back(c.reason),
        })),
      support_notes: back(r.support_notes),
      // Only codes that exist in the pupil's groups (or giftedness: none).
      catalog_cards: (r.catalog_cards ?? []).map((k) => String(k).trim()).filter((k) => known.has(k)),
    };
    return json({ draft, scale });
  } catch (e) {
    return errorResponse(e, "individualize");
  }
});
