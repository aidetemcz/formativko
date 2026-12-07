import type { SupabaseClient } from "@supabase/supabase-js";
import { field } from "./http.js";
import { gradeFromClassName, type EvaluationInput, type EvaluationMode, type EvaluationSource } from "./prompts.js";
import { pseudonymize, type PseudonymPerson } from "../../src/lib/pseudonym.js";
import { getLevel, scaleForModel } from "../../src/constants/scales.js";
import { needsForAi } from "../../src/constants/supportNeeds.js";

/**
 * What assistant 04 writes from (zadání v3 kap. 5.1): the pupil's levels per
 * criterion and proofs of learning in the period, as numbered sources, with
 * every known name replaced by its nickname. Shared by `api/generate-evaluation`
 * and Buddy's tool, so both write from the same portfolio.
 *
 * `db` is the service-role client: every query is filtered by `teacherId`.
 * Returns null when the pupil has no proofs and no levels in the period.
 */

/** "B+ (téměř splňuje očekávání)": a level is never read without its scale. */
function levelLabel(scale: string | null | undefined, code: string): string {
  const l = getLevel(scale, code);
  return l ? `${l.letter} (${l.label.toLowerCase()})` : code;
}

const SOURCE_LABELS: Record<string, string> = {
  teacher: "hodnocení učitele",
  self_qr: "sebehodnocení žáka (online propustka)",
  self_paper: "sebehodnocení žáka (papírová propustka)",
};

const TONES: Record<string, string> = {
  pratelsky: "přátelský, povzbuzující",
  formalni: "věcný, výstižný",
  vyvazeny: "věcný a zároveň vlídný",
};

const LENGTHS: Record<string, string> = {
  kratka: "2–3 věty",
  stredni: "4–6 vět",
  dlouha: "7–10 vět",
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Body = Record<string, any>;

export interface EvaluationMaterial {
  input: EvaluationInput;
  refs: Map<string, { proofId?: string; assessmentId?: string }>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  proofs: any[];
  pupil: PseudonymPerson;
}

export async function buildEvaluationInput(supabase: SupabaseClient, teacherId: string, body: Body, mode: EvaluationMode): Promise<EvaluationMaterial | null> {
  const { studentId, dateFrom, dateTo, goalId, includeSvp, includeNotes } = body;
  // The pedagogical model picks the knowledge and the scale the text speaks of.
  const { data: teacherProfile } = await supabase.from("profiles").select("pedagogical_model").eq("id", teacherId).maybeSingle();

  // The service-role client bypasses RLS, so every query below that can
  // reach another teacher's rows is filtered by teacher_id explicitly.
  const { data: student } = await supabase
    .from("students")
    .select("first_name, last_name, nickname, interests, communication_preferences, learning_styles, support_groups, support_level, gifted, task_approach, notes")
    .eq("id", studentId)
    .eq("teacher_id", teacherId)
    .single();
  if (!student) throw new Error("Student not found");

  const [{ data: people }, { data: proofLinks }, { data: previousEvals }, { data: goal }] = await Promise.all([
    supabase.from("students").select("first_name, last_name, nickname").eq("teacher_id", teacherId),
    supabase
      .from("proof_students")
      .select("proof_id, proofs_of_learning(id, title, type, date, note, lesson_id)")
      .eq("student_id", studentId),
    supabase
      .from("evaluations")
      .select("text, period, created_at")
      .eq("student_id", studentId)
      .eq("teacher_id", teacherId)
      .not("text", "is", null)
      .order("created_at", { ascending: false })
      .limit(2),
    goalId
      ? supabase
          .from("educational_goals")
          .select("id, title, description, subjects(name)")
          .eq("id", goalId)
          .eq("teacher_id", teacherId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const pupil: PseudonymPerson = {
    first_name: student.first_name,
    last_name: student.last_name,
    nickname: student.nickname,
  };
  const everyone: PseudonymPerson[] = [pupil, ...((people ?? []) as PseudonymPerson[])];
  const anon = (text: string | null | undefined) => pseudonymize(text, everyone);

  const inPeriod = (date: string | null | undefined) => {
    const day = (date ?? "").slice(0, 10);
    if (dateFrom && day < dateFrom) return false;
    if (dateTo && day > dateTo) return false;
    return true;
  };

  // --- Proofs in the period ---
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const proofsInPeriod = (proofLinks ?? []).map((pl: any) => pl.proofs_of_learning).filter(Boolean).filter((p: any) => inPeriod(p.date));

  // --- Lessons of the proofs; with a subject chosen, only that subject's proofs count ---
  const subjectId = field(body.subjectId, 100) || null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const lessonIds = [...new Set(proofsInPeriod.map((p: any) => p.lesson_id).filter(Boolean))];
  const { data: lessons } = lessonIds.length
    ? await supabase
        .from("lessons")
        .select("id, title, observation_focus, subject_id")
        .in("id", lessonIds)
        .eq("teacher_id", teacherId)
    : { data: [] };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const lessonById = new Map((lessons ?? []).map((l: any) => [l.id, l]));
  const proofs = subjectId
    ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
      proofsInPeriod.filter((p: any) => lessonById.get(p.lesson_id)?.subject_id === subjectId)
    : proofsInPeriod;

  // --- Current levels per criterion (teacher and self-assessment) ---
  const { data: levelRows } = await supabase
    .from("current_criterion_levels")
    .select("id, criterion_id, source, level, level_scale, assessed_at")
    .eq("student_id", studentId)
    .eq("teacher_id", teacherId);
  const levelsInPeriod = (levelRows ?? []).filter((l) => inPeriod(l.assessed_at));

  const criterionIds = [...new Set(levelsInPeriod.map((l) => l.criterion_id))];
  const { data: criteria } = criterionIds.length
    ? await supabase
        .from("evaluation_criteria")
        .select("id, teacher_text, description, goal_id, educational_goals!inner(title, teacher_id, subject_id)")
        .in("id", criterionIds)
        .eq("educational_goals.teacher_id", teacherId)
    : { data: [] };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const criterionById = new Map((criteria ?? []).map((c: any) => [c.id, c]));
  const levels = levelsInPeriod.filter((l) => {
    const c = criterionById.get(l.criterion_id);
    if (!c) return false;
    if (goal && c.goal_id !== goal.id) return false;
    return !subjectId || c.educational_goals?.subject_id === subjectId;
  });

  if (proofs.length === 0 && levels.length === 0) {
    return null;
  }

  // --- Sources the model cites: D1… for proofs, U1… for levels ---
  const refs = new Map<string, { proofId?: string; assessmentId?: string }>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const proofSources: EvaluationSource[] = proofs.map((p: any, i: number) => {
    const ref = `D${i + 1}`;
    refs.set(ref, { proofId: p.id });
    let line = `${anon(p.title)} (${p.type}, ${p.date})`;
    if (p.note) line += `: ${anon(p.note)}`;
    const lesson = lessonById.get(p.lesson_id);
    if (lesson) line += ` [Hodina: ${anon(lesson.title)}${lesson.observation_focus ? `; fokus: ${anon(lesson.observation_focus)}` : ""}]`;
    return { ref, line };
  });
  const levelSources: EvaluationSource[] = levels.map((l, i) => {
    const ref = `U${i + 1}`;
    refs.set(ref, { assessmentId: l.id });
    const c = criterionById.get(l.criterion_id);
    return {
      ref,
      line: `${anon(c.teacher_text || c.description)} (cíl: ${anon(c.educational_goals?.title)}) → ${levelLabel(l.level_scale, l.level)}, ${SOURCE_LABELS[l.source] ?? l.source}, ${String(l.assessed_at).slice(0, 10)}`,
    };
  });

  // --- Pupil profile ---
  const profile = [
    student.interests && `Zájmy a motivace: ${anon(student.interests)}`,
    student.communication_preferences && `Komunikační preference: ${student.communication_preferences}`,
    student.learning_styles && `Preferované styly učení: ${student.learning_styles}`,
    // Needs only as codes, level and approach (v3 kap. 5.7), and only when ticked.
    includeSvp === true && needsForAi(student) && `Potřeby ve výuce: ${needsForAi(student)}`,
    includeNotes === true && student.notes && `Poznámky učitele: ${anon(student.notes)}`,
  ]
    .filter(Boolean)
    .join("\n");

  const className = field(body.className, 100);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const g = goal as any;
  const input = {
    mode,
    nickname: pupil.nickname,
    grade: gradeFromClassName(className),
    subject: g?.subjects?.name ?? field(body.subject, 100),
    period: `${dateFrom || "neurčeno"} – ${dateTo || "neurčeno"}`,
    goal: g ? anon([g.title, g.description].filter(Boolean).join(" — ")) : "",
    profile,
    previous: (previousEvals ?? []).map((e) => `Období ${e.period}: ${anon(e.text)}`).join("\n"),
    levels: levelSources,
    proofs: proofSources,
    teacherInstructions: anon(field(body.preferences)),
    tone: TONES[body.tone] ?? TONES.pratelsky,
    length: LENGTHS[body.length] ?? LENGTHS.stredni,
    scale: scaleForModel(teacherProfile?.pedagogical_model),
    audience: (body.audience === "rodice" ? "rodice" : "zak") as "zak" | "rodice",
  };

  return { input: input as EvaluationInput, refs, proofs, pupil };
}
