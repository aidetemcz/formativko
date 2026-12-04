import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import type { LessonClassStatus, LibraryLesson } from "@/lib/library";

const PLACEMENT = "id, class_id, course_id, status, taught_on, position, classes(id, name), courses(id, name)";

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
