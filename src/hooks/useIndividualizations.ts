import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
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
  students: { id: string; first_name: string; last_name: string; nickname: string; support_groups: string[]; gifted: boolean } | null;
}

export interface EligiblePupil {
  id: string;
  first_name: string;
  last_name: string;
  nickname: string;
  support_groups: string[];
  support_level: number | null;
  gifted: boolean;
}

/** Pupils of the lesson's classes with a group of the Katalog PO or giftedness. */
export function useEligiblePupils(classIds: string[]) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["eligible_pupils", classIds],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("class_students")
        .select("students(id, first_name, last_name, nickname, support_groups, support_level, gifted)")
        .in("class_id", classIds);
      if (error) throw error;
      const seen = new Set<string>();
      return ((data ?? []) as unknown as { students: EligiblePupil | null }[])
        .map((r) => r.students)
        .filter((s): s is EligiblePupil => !!s && (s.support_groups.length > 0 || s.gifted) && !seen.has(s.id) && !!seen.add(s.id))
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
          "id, lesson_id, student_id, goal_teacher, goal_pupil, criteria, support_notes, catalog_cards, ai_draft, approved_at, students(id, first_name, last_name, nickname, support_groups, gifted)",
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
