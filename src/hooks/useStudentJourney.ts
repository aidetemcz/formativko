import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { invokeAi } from "@/lib/ai";
import {
  buildTimeline,
  type CompetenceCategory,
  type JourneyLevel,
  type JourneyPlacement,
  type JourneyProof,
} from "@/lib/journey";

/** Taught lessons of the pupil's classes with the pupil's levels and proofs (zadání v3 kap. 5.7). */
export function useStudentJourney(studentId: string | undefined) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["student_journey", studentId],
    queryFn: async () => {
      const { data: links, error: e0 } = await supabase.from("class_students").select("class_id").eq("student_id", studentId!);
      if (e0) throw e0;
      const classIds = (links ?? []).map((l) => l.class_id);
      const [{ data: placements, error: e1 }, { data: levels, error: e2 }, { data: proofLinks, error: e3 }] = await Promise.all([
        classIds.length
          ? supabase
              .from("lesson_classes")
              .select(
                "class_id, taught_on, classes(name, grade), lessons(id, title, month, topic, concept_ids, subjects(name), lesson_goals(educational_goals(title, pupil_text, mk_level, competences, evaluation_criteria(id, teacher_text, pupil_text, description, level_scale, position, sort_order))))",
              )
              .in("class_id", classIds)
              .eq("status", "taught")
          : Promise.resolve({ data: [], error: null }),
        supabase.from("current_criterion_levels").select("criterion_id, source, level, assessed_at").eq("student_id", studentId!),
        supabase.from("proof_students").select("proofs_of_learning(id, title, type, date, lesson_id)").eq("student_id", studentId!),
      ]);
      if (e1) throw e1;
      if (e2) throw e2;
      if (e3) throw e3;
      const proofs = ((proofLinks ?? []) as unknown as { proofs_of_learning: JourneyProof | null }[])
        .map((p) => p.proofs_of_learning)
        .filter(Boolean) as JourneyProof[];
      return buildTimeline((placements ?? []) as unknown as JourneyPlacement[], (levels ?? []) as JourneyLevel[], proofs);
    },
    enabled: !!user && !!studentId,
  });
}

/** The eight key competences of RVP ZV 2025 with their parts (from the concept map's RVP data). */
export function useKeyCompetences(enabled = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["rvp_kk"],
    queryFn: async () => {
      const { data, error } = await invokeAi<{ items: CompetenceCategory[] }>("concepts", { body: { action: "rvp", kind: "kk" } });
      if (error) throw error;
      return data?.items ?? [];
    },
    enabled: !!user && enabled,
    staleTime: 60 * 60 * 1000,
  });
}

/** Names of the map concepts the lessons went through, by subject. */
export function useConceptNames(subject: string, ids: string[]) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["concept_names", subject, ids],
    queryFn: async () => {
      const { data, error } = await invokeAi<{ concepts: { id: string; nazev: string }[] }>("concepts", { body: { subject, ids } });
      if (error) throw error;
      return data?.concepts ?? [];
    },
    enabled: !!user && ids.length > 0,
    staleTime: 15 * 60 * 1000,
  });
}

export interface JourneyNote {
  id: string;
  period: string;
  text: string;
  status: "draft" | "approved";
  updated_at: string;
}

export function useJourneyNote(studentId: string | undefined) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["journey_note", studentId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("student_journey_notes")
        .select("id, period, text, status, updated_at")
        .eq("student_id", studentId!)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return (data as JourneyNote | null) ?? null;
    },
    enabled: !!user && !!studentId,
  });
}

/** Ask for a new "Kde se posunout" summary and keep it as a draft. */
export function useSuggestJourneyNote() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ studentId, period }: { studentId: string; period: string }) => {
      const { data, error } = await invokeAi<{ text: string }>("journey-summary", { body: { studentId } });
      if (error) throw error;
      const text = data?.text?.trim() ?? "";
      if (!text) return null;
      const { error: e2 } = await supabase
        .from("student_journey_notes")
        .insert({ teacher_id: user!.id, student_id: studentId, period, text, status: "draft" });
      if (e2) throw e2;
      return text;
    },
    onSuccess: (_, v) => queryClient.invalidateQueries({ queryKey: ["journey_note", v.studentId] }),
  });
}

export function useSaveJourneyNote() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, text, status }: { id: string; studentId: string; text: string; status: "draft" | "approved" }) => {
      const { error } = await supabase.from("student_journey_notes").update({ text, status }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_, v) => queryClient.invalidateQueries({ queryKey: ["journey_note", v.studentId] }),
  });
}
