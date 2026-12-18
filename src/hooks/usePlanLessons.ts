import { isRvpOutcome } from "@/lib/outcomes";
import type { LessonFlow } from "@/lib/lessonFlow";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import type { Json } from "@/integrations/supabase/types";
import { planCriteriaUpdate } from "@/lib/criteriaDiff";
import type { GoalDetails } from "@/lib/taxonomy";
import { type LevelCode, type ScaleCode } from "@/constants/scales";
import { monthOrder } from "@/constants/schoolYear";

/**
 * Lessons of the new version: they live in a thematic plan (a course) and
 * each has one goal with its criteria (zadání kap. 4.3, rozhodnutí 8.1).
 */

export interface PlanLesson {
  id: string;
  title: string;
  description: string;
  month: string | null;
  hours: number | null;
  position: number | null;
  rvp_outcome: string | null;
  /** `draft` (a proposal from the generator) or `ready`. */
  status: string;
  course_id: string | null;
  class_id: string | null;
  subject_id: string | null;
  /** In a plan: "probráno" in that plan's class (lesson_classes). */
  taught?: boolean;
  taught_on?: string | null;
}

export interface LessonGoal extends GoalDetails {
  id: string;
  title: string;
  pupil_text: string;
}

export interface LessonCriterion {
  id: string;
  teacher_text: string | null;
  description: string;
  pupil_text: string | null;
  /** Pupil sentences per step of the criterion's scale. */
  scale: Record<string, string> | null;
  /** Which scale the criterion is graded on (`jctu` or `eduvia`). */
  level_scale: ScaleCode;
  svp_variants: { need: string; text: string; reason?: string }[];
  position: number | null;
  sort_order: number;
}

export interface LessonDetail extends PlanLesson {
  /** How the lesson goes, step by step (the teacher's or Buddy's plan). */
  planned_activities: string;
  /** Theme from the thematic plan; the library groups by it. */
  topic: string;
  /** Free-form lesson data; `lesson_flow` holds the course of the lesson (prompt 06). */
  materials: Record<string, unknown>;
  /** Concepts from the concept map (Matematika, Informatika). */
  concept_ids: string[];
  /** Week from the thematic plan, textbook from its notes, outcome from the ŠVP. */
  week: string | null;
  textbook: string;
  svp_outcome: string;
  /** The pupils' goal on the island of the progress map; empty = the pupil goal. */
  island_text: string;
  courses: {
    id: string;
    name: string;
    classes: { id: string; name: string; grade?: string | null } | null;
    subjects: { id: string; name: string } | null;
  } | null;
  goal: LessonGoal | null;
  criteria: LessonCriterion[];
}

/** Lessons of one plan, ordered by school month and then by position. */
export function sortLessons<T extends { month: string | null; position: number | null; title: string }>(lessons: T[]): T[] {
  return [...lessons].sort(
    (a, b) =>
      monthOrder(a.month) - monthOrder(b.month) ||
      (a.position ?? 1e9) - (b.position ?? 1e9) ||
      a.title.localeCompare(b.title, "cs"),
  );
}

export function usePlanLessons(courseId: string | undefined) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["plan_lessons", courseId],
    queryFn: async () => {
      // A plan is a class's course: its lessons are the lessons placed in it
      // (lesson_classes), each with that class's position and "probráno".
      const { data, error } = await supabase
        .from("lesson_classes")
        .select(
          "class_id, course_id, status, taught_on, position, lessons(id, title, description, month, hours, rvp_outcome, svp_outcome, status, subject_id, lesson_goals(educational_goals(id, title)))",
        )
        .eq("course_id", courseId!);
      if (error) throw error;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const rows = ((data ?? []) as any[])
        .filter((p) => p.lessons)
        .map((p) => ({
          ...p.lessons,
          class_id: p.class_id,
          course_id: p.course_id,
          position: p.position,
          taught: p.status === "taught",
          taught_on: p.taught_on,
        }));
      return sortLessons(rows).map((l) => ({
        ...(l as PlanLesson),
        goalTitle: (l.lesson_goals?.[0]?.educational_goals?.title as string | undefined) ?? null,
      }));
    },
    enabled: !!user && !!courseId,
  });
}

export function useCreatePlanLesson() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      course: { id: string; class_id: string; subject_id: string };
      title: string;
      month: string | null;
      hours: number | null;
      description: string;
      position: number;
    }) => {
      const { data, error } = await supabase
        .from("lessons")
        .insert({
          teacher_id: user!.id,
          course_id: input.course.id,
          class_id: input.course.class_id,
          subject_id: input.course.subject_id,
          title: input.title,
          month: input.month,
          hours: input.hours,
          description: input.description,
          position: input.position,
          status: "ready",
        })
        .select("id")
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: (_, input) => queryClient.invalidateQueries({ queryKey: ["plan_lessons", input.course.id] }),
  });
}

/** One lesson with its plan, goal and criteria in order. */
export async function fetchLessonDetail(lessonId: string): Promise<LessonDetail> {
  const { data, error } = await supabase
    .from("lessons")
    .select(
      "id, title, topic, description, month, hours, position, rvp_outcome, status, planned_activities, materials, concept_ids, week, textbook, svp_outcome, island_text, course_id, class_id, subject_id, subjects(id, name), courses(id, name, classes(id, name, grade), subjects(id, name)), lesson_goals(educational_goals(id, title, pupil_text, mk_level, mk_process, mk_dimension, learning_contexts, success_criterion, competences, evaluation_criteria(id, teacher_text, description, pupil_text, scale, level_scale, svp_variants, position, sort_order)))",
    )
    .eq("id", lessonId)
    .single();
  if (error) throw error;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const row = data as any;
  // One goal per lesson; an older lesson linked to several shows the first.
  const goal = row.lesson_goals?.[0]?.educational_goals ?? null;
  const criteria = ((goal?.evaluation_criteria ?? []) as LessonCriterion[]).sort(
    (a, b) => (a.position ?? a.sort_order + 1) - (b.position ?? b.sort_order + 1),
  );
  return {
    ...row,
    // A library lesson (from the generator) may have no home plan yet; its
    // subject still comes through, so prompts and the concept map know it.
    courses: row.courses ?? (row.subjects ? { id: null, name: "", classes: null, subjects: row.subjects } : null),
    goal: goal
      ? {
          id: goal.id,
          title: goal.title,
          pupil_text: goal.pupil_text ?? "",
          mk_level: goal.mk_level ?? null,
          mk_process: goal.mk_process ?? null,
          mk_dimension: goal.mk_dimension ?? null,
          learning_contexts: goal.learning_contexts ?? [],
          success_criterion: goal.success_criterion ?? "",
          competences: goal.competences ?? [],
        }
      : null,
    criteria,
  };
}

export function useLessonDetail(lessonId: string | undefined) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["lesson_detail", lessonId],
    queryFn: () => fetchLessonDetail(lessonId!),
    enabled: !!user && !!lessonId,
  });
}

function invalidateLesson(queryClient: ReturnType<typeof useQueryClient>, lessonId: string) {
  queryClient.invalidateQueries({ queryKey: ["lesson_detail", lessonId] });
  queryClient.invalidateQueries({ queryKey: ["plan_lessons"] });
  queryClient.invalidateQueries({ queryKey: ["goals"] });
  queryClient.invalidateQueries({ queryKey: ["lesson_library"] });
}

export function useUpdateLessonInfo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      ...fields
    }: {
      id: string;
      title?: string;
      topic?: string;
      description?: string;
      month?: string | null;
      hours?: number | null;
      rvp_outcome?: string | null;
      svp_outcome?: string | null;
      status?: string;
      planned_activities?: string;
      island_text?: string;
    }) => {
      const { error } = await supabase.from("lessons").update(fields).eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_, v) => invalidateLesson(queryClient, v.id),
  });
}

/**
 * Store the RVP ZV 2025 outcome Tiny picked for a lesson. An uncoded text that
 * sat in `rvp_outcome` (an ŠVP outcome from the plan) moves to `svp_outcome`.
 */
export async function saveLessonRvp(lessonId: string, outcome: string, previous?: string | null): Promise<void> {
  const svp = previous?.trim() && !isRvpOutcome(previous) ? { svp_outcome: previous.trim() } : {};
  const { error } = await supabase.from("lessons").update({ rvp_outcome: outcome, ...svp }).eq("id", lessonId);
  if (error) throw error;
}

/** Store the course of the lesson (prompt 06) next to the other materials. */
export async function saveLessonFlow(lessonId: string, flow: LessonFlow | null): Promise<void> {
  const { data, error } = await supabase.from("lessons").select("materials").eq("id", lessonId).single();
  if (error) throw error;
  const materials = { ...((data?.materials as Record<string, unknown>) ?? {}) };
  if (flow) materials.lesson_flow = flow;
  else delete materials.lesson_flow;
  const { error: e2 } = await supabase.from("lessons").update({ materials: materials as unknown as Json }).eq("id", lessonId);
  if (e2) throw e2;
}

export function useSaveLessonFlow() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ lessonId, flow }: { lessonId: string; flow: LessonFlow | null }) => saveLessonFlow(lessonId, flow),
    onSuccess: (_, v) => invalidateLesson(queryClient, v.lessonId),
  });
}

/** Goals of a deleted lesson that no other lesson still uses. */
export function orphanGoals(goalIds: string[], stillLinked: string[]): string[] {
  const linked = new Set(stillLinked);
  return [...new Set(goalIds)].filter((id) => !linked.has(id));
}

export function useDeleteLesson() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      // The lesson goes "i s jejím cílem a kritérii": goals no other lesson uses
      // are deleted with it (their criteria and pupils' levels cascade), so they
      // do not linger under the subject or feed an evaluation.
      const { data: links, error: linksError } = await supabase.from("lesson_goals").select("goal_id").eq("lesson_id", id);
      if (linksError) throw linksError;
      const goalIds = (links ?? []).map((l) => l.goal_id);
      const { error } = await supabase.from("lessons").delete().eq("id", id);
      if (error) throw error;
      if (goalIds.length) {
        const { data: shared, error: sharedError } = await supabase.from("lesson_goals").select("goal_id").in("goal_id", goalIds);
        if (sharedError) throw sharedError;
        const orphans = orphanGoals(goalIds, (shared ?? []).map((l) => l.goal_id));
        if (orphans.length) {
          const { error: goalsError } = await supabase.from("educational_goals").delete().in("id", orphans);
          if (goalsError) throw goalsError;
        }
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["plan_lessons"] });
      queryClient.invalidateQueries({ queryKey: ["lesson_library"] });
      queryClient.invalidateQueries({ queryKey: ["goals"] });
    },
  });
}

type GoalLesson = Pick<LessonDetail, "id" | "class_id" | "subject_id" | "course_id" | "courses">;

export interface SaveGoalArgs {
  lesson: GoalLesson;
  goalId: string | null;
  teacher: string;
  pupil: string;
  /** Level, process, contexts… from assistant 01; left as they are when omitted. */
  details?: GoalDetails;
}

function detailColumns(details: GoalDetails | undefined) {
  if (!details) return {};
  return {
    mk_level: details.mk_level,
    mk_process: details.mk_process,
    mk_dimension: details.mk_dimension,
    learning_contexts: details.learning_contexts as unknown as Json,
    success_criterion: details.success_criterion,
    competences: details.competences as unknown as Json,
  };
}

/** Save the lesson's one goal: create and link it, or update it in place. */
export async function saveLessonGoal(
  teacherId: string,
  { lesson, goalId, teacher, pupil, details }: SaveGoalArgs,
): Promise<string> {
  if (goalId) {
    const { error } = await supabase
      .from("educational_goals")
      .update({ title: teacher, pupil_text: pupil, ...detailColumns(details) })
      .eq("id", goalId);
    if (error) throw error;
    return goalId;
  }
  const classId = lesson.class_id ?? lesson.courses?.classes?.id;
  const { data: goal, error } = await supabase
    .from("educational_goals")
    .insert({
      teacher_id: teacherId,
      class_id: classId!,
      subject_id: lesson.subject_id ?? lesson.courses?.subjects?.id ?? null,
      course_id: lesson.course_id,
      title: teacher,
      description: "",
      pupil_text: pupil,
      ...detailColumns(details),
    })
    .select("id")
    .single();
  if (error) throw error;
  const { error: linkErr } = await supabase.from("lesson_goals").insert({ lesson_id: lesson.id, goal_id: goal.id });
  if (linkErr) throw linkErr;
  return goal.id as string;
}

export function useSaveLessonGoal() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (args: SaveGoalArgs) => saveLessonGoal(user!.id, args),
    onSuccess: (_, v) => invalidateLesson(queryClient, v.lesson.id),
  });
}

export interface CriterionDraft {
  teacher: string;
  pupil: string;
  scale: Record<string, string> | null;
  svp_variants: { need: string; text: string; reason?: string }[];
}

/** The scale a lesson's criteria use: that of its existing criteria, else the teacher's. */
export function lessonScale(criteria: { level_scale?: ScaleCode | string | null }[], teacherScale: ScaleCode): ScaleCode {
  const existing = criteria.find((c) => c.level_scale)?.level_scale;
  return existing === "eduvia" || existing === "jctu" ? existing : teacherScale;
}

/**
 * One criterion as a row. The scale is written only on insert: a criterion
 * keeps the scale it was created with (the database refuses a change once
 * pupils have levels on it).
 */
export function criterionRow(c: CriterionDraft, index: number) {
  return {
    description: c.teacher,
    teacher_text: c.teacher,
    pupil_text: c.pupil || null,
    scale: (c.scale as unknown as Json) ?? null,
    svp_variants: (c.svp_variants ?? []) as unknown as Json,
    position: index + 1,
    sort_order: index,
  };
}

/**
 * Save the goal's criteria. Criteria that keep their place are updated in
 * place, because pupils' levels hang off a criterion's id.
 */
export async function saveLessonCriteria({
  goalId,
  existingIds,
  criteria,
  levelScale = "jctu",
}: {
  goalId: string;
  existingIds: string[];
  criteria: CriterionDraft[];
  /** Scale of the lesson (`lessonScale`); new criteria get it. */
  levelScale?: ScaleCode;
}): Promise<void> {
  const plan = planCriteriaUpdate(existingIds, criteria);
  for (const [i, { id, value }] of plan.updates.entries()) {
    const { error } = await supabase.from("evaluation_criteria").update(criterionRow(value, i)).eq("id", id);
    if (error) throw error;
  }
  if (plan.inserts.length > 0) {
    const offset = plan.updates.length;
    const { error } = await supabase
      .from("evaluation_criteria")
      .insert(
        plan.inserts.map((c, i) => ({ goal_id: goalId, level_scale: levelScale, ...criterionRow(c, offset + i) })),
      );
    if (error) throw error;
  }
  if (plan.deleteIds.length > 0) {
    const { error } = await supabase.from("evaluation_criteria").delete().in("id", plan.deleteIds);
    if (error) throw error;
  }
}

export function useSaveLessonCriteria() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      lessonId: _lessonId,
      ...args
    }: {
      lessonId: string;
      goalId: string;
      existingIds: string[];
      criteria: CriterionDraft[];
      levelScale?: ScaleCode;
    }) =>
      saveLessonCriteria(args),
    onSuccess: (_, v) => invalidateLesson(queryClient, v.lessonId),
  });
}

/** Add several lessons to a plan at once (rows read from a thematic plan). */
export function useAddPlanLessons() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      course,
      rows,
      startPosition,
      sourceText,
    }: {
      course: { id: string; class_id: string; subject_id: string };
      rows: { title: string; description: string; month: string | null; hours: number | null; rvp_outcome: string | null }[];
      startPosition: number;
      sourceText?: string;
    }) => {
      const { data: inserted, error } = await supabase.from("lessons").insert(
        rows.map((r, i) => ({
          teacher_id: user!.id,
          course_id: course.id,
          class_id: course.class_id,
          subject_id: course.subject_id,
          title: r.title,
          description: r.description,
          month: r.month,
          hours: r.hours,
          // An outcome with an RVP code is RVP; anything else from the plan is the school's ŠVP.
          rvp_outcome: isRvpOutcome(r.rvp_outcome) ? r.rvp_outcome : null,
          svp_outcome: r.rvp_outcome && !isRvpOutcome(r.rvp_outcome) ? r.rvp_outcome : null,
          position: startPosition + i,
          status: "ready",
        })),
      ).select("id, title, description, rvp_outcome, svp_outcome, class_id");
      if (error) throw error;
      if (sourceText) {
        // Where the plan came from (zadání kap. 2.3, courses.source_text).
        await supabase.from("courses").update({ source_text: sourceText }).eq("id", course.id);
      }
      // The new lessons, so goals and criteria can be written for them right away.
      return inserted ?? [];
    },
    onSuccess: (_, v) => queryClient.invalidateQueries({ queryKey: ["plan_lessons", v.course.id] }),
  });
}

export interface CurrentLevel {
  student_id: string;
  criterion_id: string;
  source: "teacher" | "self_qr" | "self_paper";
  level: LevelCode;
  level_scale: ScaleCode;
  assessed_at: string;
}

/** Latest levels (teacher and self-assessment) for the given criteria. */
export function useCriterionLevels(criterionIds: string[]) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["criterion_levels", criterionIds],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("current_criterion_levels")
        .select("student_id, criterion_id, source, level, level_scale, assessed_at")
        .in("criterion_id", criterionIds);
      if (error) throw error;
      return data as CurrentLevel[];
    },
    enabled: !!user && criterionIds.length > 0,
  });
}
