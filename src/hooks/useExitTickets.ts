import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import type { LevelCode } from "@/constants/scales";

export interface LessonExitTicket {
  id: string;
  source: "self_qr" | "self_paper";
  submitted_at: string;
  pupil_comment: string;
  teacher_comment: string;
  confirmed_by_teacher: boolean;
  proof_id: string | null;
  students: { id: string; first_name: string; last_name: string } | null;
  criterion_assessments: { criterion_id: string; level: LevelCode }[];
}

/** Exit tickets pupils handed in for a lesson, newest first. */
export function useLessonExitTickets(lessonId: string | undefined) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["exit_tickets", lessonId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("exit_tickets")
        .select(
          "id, source, submitted_at, pupil_comment, teacher_comment, confirmed_by_teacher, proof_id, students(id, first_name, last_name), criterion_assessments(criterion_id, level)",
        )
        .eq("lesson_id", lessonId!)
        .order("submitted_at", { ascending: false });
      if (error) throw error;
      return data as unknown as LessonExitTicket[];
    },
    enabled: !!user && !!lessonId,
  });
}

export function useUpdateExitTicketComment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, teacherComment }: { id: string; teacherComment: string }) => {
      const { error } = await supabase.from("exit_tickets").update({ teacher_comment: teacherComment }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["exit_tickets"] }),
  });
}

export interface SelfAssessmentSession {
  id: string;
  token: string;
  expires_at: string;
}

/**
 * Open the online exit ticket for a lesson (zadání kap. 2.3). The token is
 * random and long; the session ends at the end of the day or when the teacher
 * closes it.
 */
export function useStartSelfAssessment() {
  const { user } = useAuth();
  return useMutation({
    mutationFn: async ({
      lessonId,
      classId,
      kind = "self_assessment",
    }: {
      lessonId: string;
      classId: string | null;
      /** `evidence_only`: pupils only send photos of their work (v3 kap. 5.11). */
      kind?: "self_assessment" | "evidence_only";
    }): Promise<SelfAssessmentSession> => {
      // Each class gets its own QR, so only its pupils are offered (v3 kap. 5.3).
      const { data, error } = await supabase
        .from("self_assessment_sessions")
        .insert({ teacher_id: user!.id, lesson_id: lessonId, class_id: classId, kind })
        .select("id, token, expires_at")
        .single();
      if (error) throw error;
      return data;
    },
  });
}

export function useCloseSelfAssessment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (sessionId: string) => {
      const { error } = await supabase
        .from("self_assessment_sessions")
        .update({ closed_at: new Date().toISOString() })
        .eq("id", sessionId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["exit_tickets"] });
      queryClient.invalidateQueries({ queryKey: ["criterion_levels"] });
    },
  });
}
