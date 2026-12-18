import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

export interface SchoolClass {
  id: string;
  name: string;
  teacher_id: string;
  /** Set when the teacher archived the class (a past school year); it then leaves pickers and lists. */
  archived_at?: string | null;
  /** Grade code (`GRADE_GROUPS` in schoolYear.ts); required for new classes, older ones are asked on their page. */
  grade?: string | null;
}

/**
 * The teacher's classes. Archived ones are left out unless `withArchived`:
 * the class page, prints and the evidence feed still need them.
 */
export function useClasses({ withArchived = false }: { withArchived?: boolean } = {}) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["classes", user?.id, withArchived],
    queryFn: async () => {
      const { data, error } = await supabase.from("classes").select("*").order("name");
      if (error) throw error;
      const all = data as SchoolClass[];
      return withArchived ? all : all.filter((c) => !c.archived_at);
    },
    enabled: !!user,
  });
}

const AFTER_CLASS_CHANGE = ["classes", "classes_list", "class_students", "student_classes", "all_class_students", "class_overview", "eligible_pupils"];

function invalidateClasses(queryClient: ReturnType<typeof useQueryClient>) {
  AFTER_CLASS_CHANGE.forEach((key) => queryClient.invalidateQueries({ queryKey: [key] }));
}

export function useRenameClass() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ classId, name, grade }: { classId: string; name?: string; grade?: string | null }) => {
      const patch: Record<string, unknown> = {};
      if (name !== undefined) patch.name = name;
      if (grade !== undefined) patch.grade = grade;
      const { error } = await supabase.from("classes").update(patch as never).eq("id", classId);
      if (error) throw error;
    },
    onSuccess: () => invalidateClasses(queryClient),
  });
}

/** Archive a class (keeps pupils, lessons, levels and proofs) or bring it back. */
export function useArchiveClass() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ classId, archived }: { classId: string; archived: boolean }) => {
      const { error } = await supabase
        .from("classes")
        .update({ archived_at: archived ? new Date().toISOString() : null } as never)
        .eq("id", classId);
      if (error) throw error;
    },
    onSuccess: () => invalidateClasses(queryClient),
  });
}

/** Put pupils the teacher already has into a class (those already in it are skipped). */
export function useLinkPupilsToClass() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ classId, studentIds }: { classId: string; studentIds: string[] }) => {
      if (studentIds.length === 0) return 0;
      const { error } = await supabase
        .from("class_students")
        .upsert(studentIds.map((sid) => ({ class_id: classId, student_id: sid })), { onConflict: "class_id,student_id", ignoreDuplicates: true });
      if (error) throw error;
      return studentIds.length;
    },
    onSuccess: () => invalidateClasses(queryClient),
  });
}

/** Take a pupil out of a class and its groups; the pupil, levels and proofs stay. */
export function useRemovePupilFromClass() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ classId, studentId }: { classId: string; studentId: string }) => {
      const { data: groups } = await supabase.from("student_groups").select("id").eq("class_id", classId);
      const ids = (groups ?? []).map((g) => g.id);
      if (ids.length) {
        const { error: gErr } = await supabase.from("student_group_members").delete().eq("student_id", studentId).in("group_id", ids);
        if (gErr) throw gErr;
      }
      const { error } = await supabase.from("class_students").delete().eq("class_id", classId).eq("student_id", studentId);
      if (error) throw error;
    },
    onSuccess: () => {
      invalidateClasses(queryClient);
      queryClient.invalidateQueries({ queryKey: ["student_groups"] });
    },
  });
}

export function useClassStudents(classId: string | undefined) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["class_students", classId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("class_students")
        .select("student_id, students(id, first_name, last_name, teacher_id)")
        .eq("class_id", classId!);
      if (error) throw error;
      return data.map((r: any) => r.students).filter(Boolean);
    },
    enabled: !!user && !!classId,
  });
}

export function useStudentClasses(studentId: string | undefined) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["student_classes", studentId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("class_students")
        .select("class_id, classes(id, name, grade)")
        .eq("student_id", studentId!);
      if (error) throw error;
      return data.map((r: any) => r.classes).filter(Boolean) as SchoolClass[];
    },
    enabled: !!user && !!studentId,
  });
}

export function useCreateClass() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ name, grade, studentIds }: { name: string; grade: string; studentIds: string[] }) => {
      const { data: cls, error } = await supabase
        .from("classes")
        .insert({ name, grade, teacher_id: user!.id } as never)
        .select()
        .single();
      if (error) throw error;
      if (studentIds.length > 0) {
        const rows = studentIds.map((sid) => ({ class_id: cls.id, student_id: sid }));
        const { error: err2 } = await supabase.from("class_students").insert(rows);
        if (err2) throw err2;
      }
      return cls;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["classes"] });
      queryClient.invalidateQueries({ queryKey: ["class_students"] });
    },
  });
}

export function useDeleteClass() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (classId: string) => {
      const { error: csErr } = await supabase.from("class_students").delete().eq("class_id", classId);
      if (csErr) throw csErr;
      // Unlink evaluation groups
      const { error: egErr } = await supabase.from("evaluation_groups").update({ class_id: null }).eq("class_id", classId);
      if (egErr) throw egErr;
      // Unlink lessons
      const { error: lErr } = await supabase.from("lessons").update({ class_id: null }).eq("class_id", classId);
      if (lErr) throw lErr;
      const { error } = await supabase.from("classes").delete().eq("id", classId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["classes"] });
      queryClient.invalidateQueries({ queryKey: ["class_students"] });
      queryClient.invalidateQueries({ queryKey: ["all_class_students"] });
      queryClient.invalidateQueries({ queryKey: ["student_classes"] });
    },
  });
}

/**
 * Fetches all class_students mappings in bulk (student_id + class_id).
 * Used by B01StudentProfiles and F01Classes.
 */
export function useAllClassStudents() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["all_class_students", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("class_students")
        .select("student_id, class_id");
      if (error) throw error;
      return data;
    },
    enabled: !!user,
  });
}
