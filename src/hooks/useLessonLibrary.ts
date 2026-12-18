import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import type { LessonClassStatus, LibraryLesson } from "@/lib/library";

const PLACEMENT = "id, class_id, course_id, status, taught_on, position, classes(id, name, grade), courses(id, name)";

/** Every lesson of the teacher with the classes it is used in (zadání v3 kap. 5.3). */
export function useLessonLibrary() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["lesson_library"],
    queryFn: async (): Promise<LibraryLesson[]> => {
      const { data, error } = await supabase
        .from("lessons")
        .select(
          `id, title, topic, month, status, subject_id, subjects(id, name), courses(id, name), lesson_goals(educational_goals(title, pupil_text, mk_level, evaluation_criteria(id))), lesson_classes(${PLACEMENT})`,
        )
        .order("title");
      if (error) throw error;
      return (data ?? []) as unknown as LibraryLesson[];
    },
    enabled: !!user,
  });
}

/** The classes one lesson is used in. */
export function useLessonPlacements(lessonId: string | undefined) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["lesson_placements", lessonId],
    queryFn: async () => {
      const { data, error } = await supabase.from("lesson_classes").select(PLACEMENT).eq("lesson_id", lessonId!);
      if (error) throw error;
      return ((data ?? []) as unknown as LibraryLesson["lesson_classes"]).sort((a, b) =>
        (a.classes?.name ?? "").localeCompare(b.classes?.name ?? "", "cs", { numeric: true }),
      );
    },
    enabled: !!user && !!lessonId,
  });
}

function invalidateAll(queryClient: ReturnType<typeof useQueryClient>) {
  for (const key of ["lesson_library", "lesson_placements", "lesson_detail", "plan_lessons", "class_overview", "napady"]) {
    queryClient.invalidateQueries({ queryKey: [key] });
  }
}

/** Put the lesson into a class (the class's course of that subject is found or created). */
export function useAssignLessonToClass() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ lessonId, classId }: { lessonId: string; classId: string }) => {
      const { error } = await supabase.rpc("assign_lesson_to_class", { p_lesson: lessonId, p_class: classId });
      if (error) throw error;
    },
    onSuccess: () => invalidateAll(queryClient),
  });
}

/** Take the lesson out of one class; the lesson itself stays in the library. */
export function useRemoveLessonFromClass() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ lessonId, classId }: { lessonId: string; classId: string }) => {
      const { error } = await supabase.from("lesson_classes").delete().eq("lesson_id", lessonId).eq("class_id", classId);
      if (error) throw error;
    },
    onSuccess: () => invalidateAll(queryClient),
  });
}

/** "Probráno v této třídě" and back. */
export function useSetLessonClassStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ lessonId, classId, status }: { lessonId: string; classId: string; status: LessonClassStatus }) => {
      const { error } = await supabase
        .from("lesson_classes")
        .update({ status, taught_on: status === "taught" ? new Date().toISOString().slice(0, 10) : null })
        .eq("lesson_id", lessonId)
        .eq("class_id", classId);
      if (error) throw error;
    },
    onSuccess: () => invalidateAll(queryClient),
  });
}

/**
 * A copy of the lesson with its goal and criteria. With `classId` it becomes
 * that class's own lesson and takes what was recorded in the class with it.
 */
export function useCopyLesson() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ lessonId, classId }: { lessonId: string; classId?: string | null }): Promise<string> => {
      const { data, error } = await supabase.rpc("copy_lesson", { p_lesson: lessonId, p_class: classId ?? null });
      if (error) throw error;
      return data as string;
    },
    onSuccess: () => invalidateAll(queryClient),
  });
}

/**
 * The class a lesson page works with: `?trida=` when the lesson is in that
 * class, otherwise its first class. Pupils, "probráno", QR, prints and the
 * levels overview all follow it.
 */
export function useActiveLessonClass(lessonId: string | undefined, requestedClassId: string | null) {
  const { data: placements = [], isLoading } = useLessonPlacements(lessonId);
  const active = placements.find((p) => p.class_id === requestedClassId) ?? placements[0] ?? null;
  return { placements, active, isLoading };
}

/** A lesson from step 3 of the generator, before it is stored. */
export interface DraftLessonInput {
  title: string;
  topic: string;
  month: string | null;
  week: string | null;
  description: string;
  svp_outcome: string;
  rvp_outcome: string;
  textbook: string;
}

/**
 * Store the generator's lessons in the library as drafts (`status: draft`),
 * in no class yet; "Uložit do knihovny" makes them `ready` and "Přiřadit
 * třídě" places them.
 */
export async function createDraftLessons(teacherId: string, subjectId: string | null, lessons: DraftLessonInput[]) {
  const { data, error } = await supabase
    .from("lessons")
    .insert(
      lessons.map((l, i) => ({
        teacher_id: teacherId,
        subject_id: subjectId,
        title: l.title,
        topic: l.topic,
        month: l.month || null,
        week: l.week || null,
        description: l.description,
        svp_outcome: l.svp_outcome,
        rvp_outcome: l.rvp_outcome || null,
        textbook: l.textbook,
        position: i + 1,
        status: "draft",
      })),
    )
    .select("id, title, description, rvp_outcome, topic, svp_outcome, textbook, position");
  if (error) throw error;
  return (data ?? []).sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
}

export async function setLessonConcepts(lessonId: string, conceptIds: string[]) {
  const { error } = await supabase.from("lessons").update({ concept_ids: conceptIds }).eq("id", lessonId);
  if (error) throw error;
}

/** "Uložit do knihovny": drafts become ready; optionally each is placed in a class. */
export function useFinishGeneratedLessons() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ lessonIds, classId }: { lessonIds: string[]; classId: string | null }) => {
      const { error } = await supabase.from("lessons").update({ status: "ready" }).in("id", lessonIds);
      if (error) throw error;
      if (classId) {
        // In order, so the class's plan keeps the generator's order.
        for (const id of lessonIds) {
          const { error: e } = await supabase.rpc("assign_lesson_to_class", { p_lesson: id, p_class: classId });
          if (e) throw e;
        }
      }
    },
    onSuccess: () => invalidateAll(queryClient),
  });
}

/** "Nová lekce" in the library: one lesson of a subject, in no class yet (it is assigned on its page). */
export function useCreateLibraryLesson() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { title: string; subjectId: string | null; month: string | null; description: string }) => {
      const { data, error } = await supabase
        .from("lessons")
        .insert({
          teacher_id: user!.id,
          title: input.title,
          subject_id: input.subjectId,
          month: input.month,
          description: input.description,
          status: "ready",
        })
        .select("id")
        .single();
      if (error) throw error;
      return data.id as string;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["lesson_library"] }),
  });
}
