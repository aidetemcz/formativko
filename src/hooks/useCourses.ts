import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

export interface PlanFile {
  name: string;
  path: string;
}

export const MAX_PLAN_FILES = 5;

/** The plan's files, also from plans saved before several files were possible. */
export function planFilesOf(c: Pick<Course, "plan_files" | "thematic_plan_file_name" | "thematic_plan_file_url">): PlanFile[] {
  if (c.plan_files && c.plan_files.length) return c.plan_files;
  return c.thematic_plan_file_url ? [{ name: c.thematic_plan_file_name ?? "Soubor", path: c.thematic_plan_file_url }] : [];
}

export interface Course {
  id: string;
  teacher_id: string;
  class_id: string;
  subject_id: string;
  name: string;
  thematic_plan_file_name: string | null;
  thematic_plan_file_url: string | null;
  /** Files attached to the plan (at most MAX_PLAN_FILES); the first is also in thematic_plan_file_*. */
  plan_files?: PlanFile[] | null;
  created_at: string;
  updated_at: string;
  classes?: { id: string; name: string; grade?: string | null } | null;
  subjects?: { id: string; name: string } | null;
}

export function useCourses() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["courses", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("courses")
        .select("*, classes(id, name, grade), subjects(id, name)")
        .order("name");
      if (error) throw error;
      return data as unknown as Course[];
    },
    enabled: !!user,
  });
}

export function useCourse(courseId: string | undefined) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["courses", "detail", courseId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("courses")
        .select("*, classes(id, name, grade), subjects(id, name)")
        .eq("id", courseId!)
        .single();
      if (error) throw error;
      return data as unknown as Course;
    },
    enabled: !!user && !!courseId,
  });
}

export function useCreateCourse() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      name, classId, subjectId, files = [],
    }: {
      name: string; classId: string; subjectId: string; files?: PlanFile[];
    }) => {
      const { data, error } = await supabase
        .from("courses")
        .insert({
          name,
          class_id: classId,
          subject_id: subjectId,
          teacher_id: user!.id,
          thematic_plan_file_name: files[0]?.name ?? null,
          thematic_plan_file_url: files[0]?.path ?? null,
          plan_files: files,
        } as never)
        .select("*, classes(id, name, grade), subjects(id, name)")
        .single();
      if (error) throw error;
      return data as unknown as Course;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["courses"] });
    },
  });
}

export function useUpdateCourse() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id, name, classId, subjectId, files,
    }: {
      id: string; name: string; classId: string; subjectId: string; files?: PlanFile[];
    }) => {
      const update: Record<string, unknown> = {
        name,
        class_id: classId,
        subject_id: subjectId,
      };
      if (files !== undefined) {
        update.thematic_plan_file_name = files[0]?.name ?? null;
        update.thematic_plan_file_url = files[0]?.path ?? null;
        update.plan_files = files;
      }
      const { error } = await supabase
        .from("courses")
        .update(update)
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["courses"] });
    },
  });
}

// --- Course seating positions ---

export interface CourseSeat {
  student_id: string;
  seat_row: number;
  seat_col: number;
}

export function useCourseSeating(courseId: string | undefined) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["course_seating", courseId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("course_student_seats")
        .select("student_id, seat_row, seat_col")
        .eq("course_id", courseId!);
      if (error) throw error;
      return (data || []) as CourseSeat[];
    },
    enabled: !!user && !!courseId,
  });
}

export function useSaveCourseSeating() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      courseId,
      positions,
    }: {
      courseId: string;
      positions: { studentId: string; row: number | null; col: number | null }[];
    }) => {
      // Delete all existing seats for this course
      const { error: delErr } = await supabase
        .from("course_student_seats")
        .delete()
        .eq("course_id", courseId);
      if (delErr) throw delErr;
      // Insert only positioned students
      const rows = positions
        .filter((p) => p.row != null && p.col != null)
        .map((p) => ({
          course_id: courseId,
          student_id: p.studentId,
          seat_row: p.row!,
          seat_col: p.col!,
        }));
      if (rows.length > 0) {
        const { error: insErr } = await supabase
          .from("course_student_seats")
          .insert(rows);
        if (insErr) throw insErr;
      }
    },
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: ["course_seating", vars.courseId] });
    },
  });
}

const AFTER_PLAN_CHANGE = ["courses", "plans_list", "plan_lessons", "lesson_library", "classes_list"];

/**
 * Delete a thematic plan. Its lessons stay in the library and in their
 * classes (their `course_id` becomes empty), with pupils' levels and proofs.
 */
export function useDeleteCourse() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (courseId: string) => {
      const { error } = await supabase.from("courses").delete().eq("id", courseId);
      if (error) throw error;
    },
    onSuccess: () => AFTER_PLAN_CHANGE.forEach((key) => queryClient.invalidateQueries({ queryKey: [key] })),
  });
}

/**
 * Use a plan for another class (next year, a parallel class): a new plan of
 * the same subject for that class, holding the same lessons in the same order,
 * all "planned". The lessons are shared, as everywhere in the library; a
 * lesson the class already has keeps its place.
 */
export function useAssignPlanToClass() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ courseId, classId, name, subjectId }: { courseId: string; classId: string; name: string; subjectId?: string }): Promise<string> => {
      const { data: source, error } = await supabase.from("courses").select("subject_id, school_year, period").eq("id", courseId).single();
      if (error) throw error;
      const { data: rows, error: rowsError } = await supabase
        .from("lesson_classes")
        .select("lesson_id, position")
        .eq("course_id", courseId)
        .order("position", { ascending: true, nullsFirst: false });
      if (rowsError) throw rowsError;
      const { data: created, error: createError } = await supabase
        .from("courses")
        .insert({ teacher_id: user!.id, class_id: classId, subject_id: subjectId ?? source.subject_id, name, period: source.period })
        .select("id")
        .single();
      if (createError) throw createError;
      if (rows?.length) {
        const { error: insertError } = await supabase.from("lesson_classes").upsert(
          rows.map((r, i) => ({ teacher_id: user!.id, lesson_id: r.lesson_id, class_id: classId, course_id: created.id, position: i + 1, status: "planned" })),
          { onConflict: "lesson_id,class_id", ignoreDuplicates: true },
        );
        if (insertError) throw insertError;
      }
      return created.id as string;
    },
    onSuccess: () => AFTER_PLAN_CHANGE.forEach((key) => queryClient.invalidateQueries({ queryKey: [key] })),
  });
}

/** All plans with their subject, class and number of lessons (Učivo → Tematické plány). */
export function usePlansList() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["plans_list"],
    enabled: !!user,
    queryFn: async () => {
      const [courses, rows] = await Promise.all([
        supabase.from("courses").select("id, name, class_id, subject_id, updated_at, classes(id, name, grade), subjects(id, name)").order("name"),
        supabase.from("lesson_classes").select("course_id").not("course_id", "is", null),
      ]);
      if (courses.error) throw courses.error;
      if (rows.error) throw rows.error;
      const count = new Map<string, number>();
      for (const r of rows.data ?? []) count.set(r.course_id!, (count.get(r.course_id!) ?? 0) + 1);
      return ((courses.data ?? []) as unknown as (Course & { updated_at: string })[]).map((c) => ({ ...c, lessons: count.get(c.id) ?? 0 }));
    },
  });
}

/** Replace the plan's files (at most MAX_PLAN_FILES); the first also goes to thematic_plan_file_*. */
export function useSetPlanFiles() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, files }: { id: string; files: PlanFile[] }) => {
      const kept = files.slice(0, MAX_PLAN_FILES);
      const { error } = await supabase
        .from("courses")
        .update({ plan_files: kept, thematic_plan_file_name: kept[0]?.name ?? null, thematic_plan_file_url: kept[0]?.path ?? null } as never)
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["courses"] }),
  });
}
