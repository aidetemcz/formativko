import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { hasNeeds } from "@/constants/supportNeeds";
import { useAuth } from "@/contexts/AuthContext";
import type { Json } from "@/integrations/supabase/types";
import { invokeAi } from "@/lib/ai";

/** One reworded criterion; levels still go to `criterion_id` (zadání v3 kap. 5.8). */
export interface IndividualCriterion {
  criterion_id: string;
  teacher_text: string;
  pupil_text: string;
  scale_texts: Record<string, string>;
  reason: string;
}

export interface IndividualDraft {
  goal_teacher: string;
  goal_pupil: string;
  goal_warning?: string;
  criteria: IndividualCriterion[];
  support_notes: string;
  catalog_cards: string[];
}

export interface Individualization extends IndividualDraft {
  id: string;
  lesson_id: string;
  student_id: string;
  approved_at: string | null;
  ai_draft: IndividualDraft | null;
  /** The teacher's own note on the pupil for this lesson; a row may hold only this. */
  teacher_note: string;
  students: { id: string; first_name: string; last_name: string; nickname: string; task_approach: string | null; needs_text?: string | null } | null;
}

export interface EligiblePupil {
  id: string;
  first_name: string;
  last_name: string;
  nickname: string;
  task_approach: string | null;
  needs_text?: string | null;
}

/** Pupils of the lesson's classes who need more support, welcome a challenge or have needs written down. */
export function useEligiblePupils(classIds: string[]) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["eligible_pupils", classIds],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("class_students")
        .select("students(id, first_name, last_name, nickname, task_approach, needs_text)")
        .in("class_id", classIds);
      if (error) throw error;
      const seen = new Set<string>();
      return ((data ?? []) as unknown as { students: EligiblePupil | null }[])
        .map((r) => r.students)
        .filter((s): s is EligiblePupil => !!s && hasNeeds(s) && !seen.has(s.id) && !!seen.add(s.id))
        .sort((a, b) => a.last_name.localeCompare(b.last_name, "cs"));
    },
    enabled: !!user && classIds.length > 0,
  });
}

export function useIndividualizations(lessonId: string | undefined) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["individualizations", lessonId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("lesson_individualizations")
        .select(
          "id, lesson_id, student_id, goal_teacher, goal_pupil, criteria, support_notes, catalog_cards, ai_draft, approved_at, teacher_note, students(id, first_name, last_name, nickname, support_groups, gifted)",
        )
        .eq("lesson_id", lessonId!);
      if (error) throw error;
      return ((data ?? []) as unknown as Individualization[]).sort((a, b) =>
        (a.students?.last_name ?? "").localeCompare(b.students?.last_name ?? "", "cs"),
      );
    },
    enabled: !!user && !!lessonId,
  });
}

/** Ask the model for one pupil and keep the result as a draft (replaces an earlier one). */
export async function draftIndividualization(teacherId: string, lessonId: string, studentId: string, includeNotes: boolean) {
  const { data, error } = await invokeAi<{ draft: IndividualDraft }>("individualize", { body: { lessonId, studentId, includeNotes } });
  if (error) throw error;
  const draft = data!.draft;
  const { error: e2 } = await supabase.from("lesson_individualizations").upsert(
    {
      teacher_id: teacherId,
      lesson_id: lessonId,
      student_id: studentId,
      goal_teacher: draft.goal_teacher,
      goal_pupil: draft.goal_pupil,
      criteria: draft.criteria as unknown as Json,
      support_notes: draft.support_notes,
      catalog_cards: draft.catalog_cards,
      ai_draft: draft as unknown as Json,
      approved_at: null,
    },
    { onConflict: "lesson_id,student_id" },
  );
  if (e2) throw e2;
}

export function useSaveIndividualization() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      approve,
      ...patch
    }: { id: string; lessonId: string; approve: boolean } & Pick<IndividualDraft, "goal_teacher" | "goal_pupil" | "criteria" | "support_notes">) => {
      const { lessonId: _l, ...fields } = patch as typeof patch & { lessonId: string };
      const { error } = await supabase
        .from("lesson_individualizations")
        .update({
          ...fields,
          criteria: fields.criteria as unknown as Json,
          approved_at: approve ? new Date().toISOString() : null,
        })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_, v) => queryClient.invalidateQueries({ queryKey: ["individualizations", v.lessonId] }),
  });
}

/** A row holds a draft once the assistant wrote one (or the teacher edited it); a note alone is no draft. */
export function hasDraft(item: Pick<Individualization, "ai_draft" | "criteria" | "goal_teacher" | "support_notes">): boolean {
  return !!item.ai_draft || item.criteria.length > 0 || !!item.goal_teacher || !!item.support_notes;
}

/**
 * The teacher's note on a pupil for this lesson. Upserts only the note, so a
 * draft written later (or earlier) keeps it; the assistant reads it with
 * names swapped for nicknames.
 */
export function useSaveTeacherNote() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ lessonId, studentId, note }: { lessonId: string; studentId: string; note: string }) => {
      const { error } = await supabase
        .from("lesson_individualizations")
        .upsert({ teacher_id: user!.id, lesson_id: lessonId, student_id: studentId, teacher_note: note.trim() }, { onConflict: "lesson_id,student_id" });
      if (error) throw error;
    },
    onSuccess: (_, v) => queryClient.invalidateQueries({ queryKey: ["individualizations", v.lessonId] }),
  });
}

/** How many pupils a class has, for "Dalších N žáků pracuje podle společného zadání". */
export function useClassSize(classId: string | null) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["class_size", classId],
    queryFn: async () => {
      const { count, error } = await supabase.from("class_students").select("student_id", { count: "exact", head: true }).eq("class_id", classId!);
      if (error) throw error;
      return count ?? 0;
    },
    enabled: !!user && !!classId,
  });
}

export function useDeleteIndividualization() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id }: { id: string; lessonId: string }) => {
      const { error } = await supabase.from("lesson_individualizations").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_, v) => queryClient.invalidateQueries({ queryKey: ["individualizations", v.lessonId] }),
  });
}
