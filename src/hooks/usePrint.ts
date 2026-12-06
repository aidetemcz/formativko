import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import type { ScaleCode } from "@/constants/scales";
import { sheetKey, type PrintIndividual } from "@/lib/print";

/** A pupil as printed sheets need them: the name for the teacher, the nickname for the sheet. */
export interface PrintPupil {
  id: string;
  first_name: string;
  last_name: string;
  nickname: string;
}

/** Pupils of a class in the order of the class list (surname, then first name). */
export function useClassPupils(classId: string | null | undefined) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["print_pupils", classId],
    queryFn: async (): Promise<PrintPupil[]> => {
      const { data, error } = await supabase
        .from("class_students")
        .select("students(id, first_name, last_name, nickname)")
        .eq("class_id", classId!);
      if (error) throw error;
      return (data ?? [])
        .map((r: { students: PrintPupil | null }) => r.students)
        .filter(Boolean)
        .sort((a, b) => a.last_name.localeCompare(b.last_name, "cs") || a.first_name.localeCompare(b.first_name, "cs"));
    },
    enabled: !!user && !!classId,
  });
}

/** Approved individual goals and criteria for these lessons (phase 6). */
export function useApprovedIndividualizations(lessonIds: string[]) {
  const { user } = useAuth();
  const key = [...lessonIds].sort().join(",");
  return useQuery({
    queryKey: ["print_individualizations", key],
    queryFn: async (): Promise<PrintIndividual[]> => {
      const { data, error } = await supabase
        .from("lesson_individualizations")
        .select("student_id, lesson_id, goal_pupil, criteria")
        .in("lesson_id", lessonIds)
        .not("approved_at", "is", null);
      if (error) throw error;
      return (data ?? []) as unknown as PrintIndividual[];
    },
    enabled: !!user && lessonIds.length > 0,
  });
}

export interface SheetRequest {
  student_id: string;
  lesson_ids: string[];
}

/**
 * The QR codes of the sheets about to be printed: existing codes are reused,
 * new ones are created. Keyed by `sheetKey(student, lessons)`.
 */
export function useSheetCodes(kind: "propustka" | "kniha", classId: string | null | undefined, sheets: SheetRequest[]) {
  const { user } = useAuth();
  const key = sheets.map((s) => sheetKey(s.student_id, s.lesson_ids)).sort().join("|");
  return useQuery({
    queryKey: ["print_sheets", kind, classId, key],
    queryFn: async (): Promise<Map<string, string>> => {
      const rows = sheets.map((s) => ({
        teacher_id: user!.id,
        kind,
        student_id: s.student_id,
        class_id: classId ?? null,
        lesson_ids: [...s.lesson_ids].sort(),
      }));
      const codes = new Map<string, string>();
      // Small batches keep the request short for a whole class's book.
      for (let i = 0; i < rows.length; i += 200) {
        const { data, error } = await supabase
          .from("print_sheets")
          .upsert(rows.slice(i, i + 200), { onConflict: "teacher_id,kind,student_id,class_id,lesson_ids" })
          .select("student_id, lesson_ids, code");
        if (error) throw error;
        for (const r of data ?? []) codes.set(sheetKey(r.student_id, r.lesson_ids), r.code);
      }
      return codes;
    },
    enabled: !!user && sheets.length > 0,
    staleTime: Infinity,
  });
}

/** The sheet a scanned QR code points to. */
export function usePrintSheet(code: string | undefined) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["print_sheet", code],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("print_sheets")
        .select("kind, student_id, class_id, lesson_ids")
        .eq("code", code!.toLowerCase())
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!user && !!code,
  });
}

/** A lesson as the progress book and the island map print it. */
export interface PrintLesson {
  id: string;
  title: string;
  topic: string;
  month: string | null;
  island_text: string;
  subject_id: string | null;
  subject: string;
  /** `draft` lessons from the generator are left out of prints. */
  lessonStatus: string;
  /** In this class. */
  position: number | null;
  status: string;
  taught_on: string | null;
  added_at: string;
  goal: { title: string; pupil_text: string | null } | null;
  criteria: {
    id: string;
    pupil_text: string | null;
    teacher_text: string | null;
    description: string;
    level_scale: ScaleCode;
    scale: unknown;
    position: number | null;
    sort_order: number;
  }[];
}

/** Lessons placed in a class (lesson_classes), with goal and criteria, for the book and the map. */
export function useClassPrintLessons(classId: string | null | undefined) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["print_lessons", classId],
    queryFn: async (): Promise<PrintLesson[]> => {
      const { data, error } = await supabase
        .from("lesson_classes")
        .select(
          "position, status, taught_on, created_at, lessons(id, title, topic, month, island_text, subject_id, status, subjects(name), lesson_goals(educational_goals(title, pupil_text, evaluation_criteria(id, pupil_text, teacher_text, description, level_scale, scale, position, sort_order))))",
        )
        .eq("class_id", classId!);
      if (error) throw error;
      // The nested select is wider than the generated types follow.
      type Row = { position: number | null; status: string; taught_on: string | null; created_at: string; lessons: Record<string, any> | null }; // eslint-disable-line @typescript-eslint/no-explicit-any
      return ((data ?? []) as unknown as Row[])
        .filter((r) => r.lessons)
        .map((r) => {
          const l = r.lessons;
          const goal = l.lesson_goals?.[0]?.educational_goals ?? null;
          return {
            id: l.id,
            title: l.title,
            topic: l.topic ?? "",
            month: l.month,
            island_text: l.island_text ?? "",
            subject_id: l.subject_id,
            subject: l.subjects?.name ?? "",
            lessonStatus: l.status ?? "ready",
            position: r.position,
            status: r.status,
            taught_on: r.taught_on,
            added_at: r.created_at,
            goal: goal ? { title: goal.title, pupil_text: goal.pupil_text } : null,
            criteria: [...(goal?.evaluation_criteria ?? [])].sort(
              (a, b) => (a.position ?? a.sort_order + 1) - (b.position ?? b.sort_order + 1),
            ),
          };
        });
    },
    enabled: !!user && !!classId,
  });
}
