import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import type { ClassListInput } from "@/lib/classList";

/**
 * Everything the classes page needs (variant B, 11. 12. 2026): classes, their
 * pupils (for counts and search), subjects of their plans, lessons taught in
 * them and the proofs and levels tied to those lessons. Rows are built in
 * `classRows` (src/lib/classList.ts).
 */
export function useClassesList() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["classes_list"],
    enabled: !!user,
    queryFn: async (): Promise<ClassListInput> => {
      const [classes, pupils, courses, taught] = await Promise.all([
        supabase.from("classes").select("id, name, archived_at").order("name"),
        supabase.from("class_students").select("class_id, students(id, first_name, last_name)"),
        supabase.from("courses").select("class_id, subjects(name)"),
        supabase.from("lesson_classes").select("class_id, lesson_id, taught_on, updated_at").eq("status", "taught"),
      ]);
      for (const r of [classes, pupils, courses, taught]) if (r.error) throw r.error;
      const lessonIds = [...new Set((taught.data ?? []).map((t) => t.lesson_id))];
      const [levels, proofs] = lessonIds.length
        ? await Promise.all([
            supabase.from("criterion_assessments").select("lesson_id, student_id, created_at").in("lesson_id", lessonIds),
            supabase.from("proofs_of_learning").select("lesson_id, created_at, proof_students(student_id)").in("lesson_id", lessonIds),
          ])
        : [{ data: [], error: null }, { data: [], error: null }];
      if (levels.error) throw levels.error;
      if (proofs.error) throw proofs.error;
      type ProofRow = { lesson_id: string | null; created_at: string; proof_students: { student_id: string }[] | null };
      return {
        classes: ((classes.data ?? []) as unknown as { id: string; name: string; archived_at: string | null }[]).filter((c) => !c.archived_at),
        archived: ((classes.data ?? []) as unknown as { id: string; name: string; archived_at: string | null }[])
          .filter((c) => c.archived_at)
          .map((c) => ({ id: c.id, name: c.name })),
        pupils: ((pupils.data ?? []) as unknown as { class_id: string; students: ClassListInput["pupils"][number]["student"] | null }[])
          .filter((p) => p.students)
          .map((p) => ({ class_id: p.class_id, student: p.students! })),
        subjects: ((courses.data ?? []) as unknown as { class_id: string; subjects: { name: string } | null }[])
          .filter((c) => c.subjects?.name)
          .map((c) => ({ class_id: c.class_id, name: c.subjects!.name })),
        taught: (taught.data ?? []).map((t) => ({ class_id: t.class_id, lesson_id: t.lesson_id, at: t.taught_on ?? t.updated_at })),
        evidence: [
          ...((levels.data ?? []) as { lesson_id: string | null; student_id: string; created_at: string }[])
            .filter((l) => l.lesson_id)
            .map((l) => ({ lesson_id: l.lesson_id!, student_id: l.student_id, at: l.created_at })),
          ...((proofs.data ?? []) as unknown as ProofRow[]).flatMap((p) =>
            p.lesson_id ? (p.proof_students ?? []).map((s) => ({ lesson_id: p.lesson_id!, student_id: s.student_id, at: p.created_at })) : [],
          ),
        ],
      };
    },
  });
}
