import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { invokeAi } from "@/lib/ai";
import { buildUploadPath, createSignedUrl, EDGE_FUNCTION_URL_TTL_SECONDS } from "@/lib/storage";
import type { PaperPage } from "@/lib/paperImages";
import { depseudonymizeAll } from "@/lib/pseudonym";
import { groupScanPages, type FotoPayload, type HlasPayload, type KnihaPayload, type PendingKind, type PropustkaPayload, type ScanPage, type SkenPayload } from "@/lib/pending";
import { isLevelCode, type ScaleCode } from "@/constants/scales";

export interface PendingCriterion {
  id: string;
  text: string;
  level_scale: ScaleCode;
}

export interface PendingLesson {
  id: string;
  title: string;
  goal_id: string | null;
  criteria: PendingCriterion[];
}

export interface PendingItem {
  id: string;
  kind: PendingKind;
  source: string;
  payload: PropustkaPayload | KnihaPayload | SkenPayload | HlasPayload | FotoPayload;
  file_path: string | null;
  student_id: string | null;
  lesson_id: string | null;
  class_id: string | null;
  sheet_code: string | null;
  needs_review: boolean;
  created_at: string;
  students: { first_name: string; last_name: string; nickname: string } | null;
}

/** Lessons the queue's items speak about, with goal and criteria. */
async function loadLessons(ids: string[]): Promise<Map<string, PendingLesson>> {
  if (ids.length === 0) return new Map();
  const { data, error } = await supabase
    .from("lessons")
    .select(
      "id, title, lesson_goals(educational_goals(id, evaluation_criteria(id, pupil_text, teacher_text, description, level_scale, position, sort_order)))",
    )
    .in("id", ids);
  if (error) throw error;
  return new Map(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ((data ?? []) as any[]).map((l) => {
      const goal = l.lesson_goals?.[0]?.educational_goals ?? null;
      const criteria = [...(goal?.evaluation_criteria ?? [])]
        .sort((a, b) => (a.position ?? a.sort_order + 1) - (b.position ?? b.sort_order + 1))
        .map((c) => ({ id: c.id, text: c.pupil_text || c.teacher_text || c.description, level_scale: c.level_scale ?? "jctu" }));
      return [l.id, { id: l.id, title: l.title, goal_id: goal?.id ?? null, criteria }];
    }),
  );
}

export function lessonIdsOf(item: Pick<PendingItem, "kind" | "lesson_id" | "payload">): string[] {
  if (item.kind === "kniha") return (item.payload as KnihaPayload).entries?.map((e) => e.lesson_id) ?? [];
  return item.lesson_id ? [item.lesson_id] : [];
}

/** What waits for the teacher, oldest first, with the lessons it is about. */
export function usePendingItems() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["pending_items", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("pending_items")
        .select("id, kind, source, payload, file_path, student_id, lesson_id, class_id, sheet_code, needs_review, created_at, students(first_name, last_name, nickname)")
        .eq("status", "pending")
        .order("created_at");
      if (error) throw error;
      const items = (data ?? []) as unknown as PendingItem[];
      const lessons = await loadLessons([...new Set(items.flatMap(lessonIdsOf))]);
      return { items, lessons };
    },
    enabled: !!user,
  });
}

/** The number on "Důkazy" in the menu. */
export function usePendingCount() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["pending_items", "count", user?.id],
    queryFn: async () => {
      const { count, error } = await supabase.from("pending_items").select("id", { count: "exact", head: true }).eq("status", "pending");
      if (error) throw error;
      return count ?? 0;
    },
    enabled: !!user,
    refetchInterval: 60_000,
  });
}

/** Store one read sheet for one lesson: the photo as a proof, the ticket, the pupil's own levels. */
async function savePaperTicket(
  teacherId: string,
  t: {
    lesson: PendingLesson;
    studentId: string;
    filePath: string | null;
    levels: Record<string, string | null>;
    pupilComment: string;
    teacherComment?: string;
    sheetCode: string | null;
    title: string;
  },
) {
  const today = new Date().toISOString().slice(0, 10);
  const { data: proof, error: proofErr } = await supabase
    .from("proofs_of_learning")
    .insert({
      teacher_id: teacherId,
      title: t.title,
      type: "camera",
      note: t.pupilComment,
      date: today,
      lesson_id: t.lesson.id,
      file_url: t.filePath,
      file_name: t.filePath?.split("/").pop() ?? null,
    })
    .select("id")
    .single();
  if (proofErr) throw proofErr;
  const { error: linkErr } = await supabase.from("proof_students").insert({ proof_id: proof.id, student_id: t.studentId });
  if (linkErr) throw linkErr;
  if (t.lesson.goal_id) await supabase.from("proof_goals").insert({ proof_id: proof.id, goal_id: t.lesson.goal_id });

  const { data: ticket, error: ticketErr } = await supabase
    .from("exit_tickets")
    .insert({
      teacher_id: teacherId,
      lesson_id: t.lesson.id,
      student_id: t.studentId,
      source: "self_paper",
      proof_id: proof.id,
      pupil_comment: t.pupilComment,
      teacher_comment: t.teacherComment ?? "",
      confirmed_by_teacher: true,
      sheet_code: t.sheetCode,
    })
    .select("id")
    .single();
  if (ticketErr) throw ticketErr;

  const levels = t.lesson.criteria.filter((c) => isLevelCode(c.level_scale, t.levels[c.id]));
  if (levels.length > 0) {
    const { error } = await supabase.from("criterion_assessments").insert(
      levels.map((c) => ({
        teacher_id: teacherId,
        student_id: t.studentId,
        criterion_id: c.id,
        level: t.levels[c.id],
        source: "self_paper",
        lesson_id: t.lesson.id,
        proof_id: proof.id,
        exit_ticket_id: ticket.id,
        confirmed_by_teacher: true,
      })),
    );
    if (error) throw error;
  }
}

/** Store what an approved item proposes; nothing of it existed until now. */
export async function approveItem(teacherId: string, item: PendingItem, lessons: Map<string, PendingLesson>) {
  if (item.kind === "hlas") {
    if (!(item.payload as HlasPayload).student_ids?.length) throw new Error("Vyberte žáka.");
  } else if (!item.student_id) throw new Error("Vyberte žáka.");
  if (item.kind === "propustka") {
    const lesson = lessons.get(item.lesson_id ?? "");
    if (!lesson) throw new Error("Lekce už neexistuje.");
    const p = item.payload as PropustkaPayload;
    await savePaperTicket(teacherId, {
      lesson,
      studentId: item.student_id,
      filePath: item.file_path,
      levels: p.levels,
      pupilComment: p.pupil_comment.trim(),
      teacherComment: p.teacher_comment?.trim(),
      sheetCode: item.sheet_code,
      title: `Propustka ${new Date().toLocaleDateString("cs-CZ")}`,
    });
  } else if (item.kind === "kniha") {
    const p = item.payload as KnihaPayload;
    const filled = p.entries.filter((e) => Object.values(e.levels).some(Boolean) || e.pupil_comment.trim());
    for (const [i, e] of filled.entries()) {
      const lesson = lessons.get(e.lesson_id);
      if (!lesson) continue;
      const last = i === filled.length - 1;
      await savePaperTicket(teacherId, {
        lesson,
        studentId: item.student_id,
        filePath: item.file_path,
        levels: e.levels,
        pupilComment: [e.pupil_comment.trim(), last && p.own_goal.trim() ? `Můj cíl na příště: ${p.own_goal.trim()}` : ""]
          .filter(Boolean)
          .join("\n"),
        sheetCode: item.sheet_code,
        title: `Kniha pokroku${e.date ? ` ${e.date}` : ""}`,
      });
    }
  } else if (item.kind === "hlas") {
    const p = item.payload as HlasPayload;
    const lesson = lessons.get(item.lesson_id ?? "");
    const today = new Date().toISOString().slice(0, 10);
    // The transcript keeps nicknames in the queue; the proof gets the names back.
    const { data: people } = item.class_id
      ? await supabase.from("class_students").select("students(first_name, last_name, nickname)").eq("class_id", item.class_id)
      : { data: [] };
    const pupils = ((people ?? []) as { students: { first_name: string; last_name: string; nickname: string } | null }[])
      .map((r) => r.students)
      .filter(Boolean);
    const note = depseudonymizeAll([p.note, p.transcript && `Přepis: ${p.transcript}`].filter(Boolean).join("\n\n"), pupils);
    const { data: proof, error } = await supabase
      .from("proofs_of_learning")
      .insert({
        teacher_id: teacherId,
        title: `Hlasová poznámka ${new Date().toLocaleDateString("cs-CZ")}`,
        type: "voice",
        note,
        date: today,
        lesson_id: item.lesson_id,
        file_url: item.file_path,
        file_name: item.file_path?.split("/").pop() ?? null,
      })
      .select("id")
      .single();
    if (error) throw error;
    const { error: linkErr } = await supabase.from("proof_students").insert(p.student_ids.map((id) => ({ proof_id: proof.id, student_id: id })));
    if (linkErr) throw linkErr;
    if (lesson?.goal_id) await supabase.from("proof_goals").insert({ proof_id: proof.id, goal_id: lesson.goal_id });
    const criterion = lesson?.criteria.find((c) => c.id === p.criterion_id);
    if (criterion && isLevelCode(criterion.level_scale, p.level)) {
      const { error: levelErr } = await supabase.from("criterion_assessments").insert(
        p.student_ids.map((id) => ({
          teacher_id: teacherId,
          student_id: id,
          criterion_id: criterion.id,
          level: p.level,
          source: "teacher",
          lesson_id: item.lesson_id,
          proof_id: proof.id,
          confirmed_by_teacher: true,
        })),
      );
      if (levelErr) throw levelErr;
    }
  } else if (item.kind === "foto") {
    const p = item.payload as FotoPayload;
    const lesson = lessons.get(item.lesson_id ?? "");
    const { data: proof, error } = await supabase
      .from("proofs_of_learning")
      .insert({
        teacher_id: teacherId,
        title: "Fotka práce od žáka",
        type: "camera",
        note: p.note ?? "",
        date: item.created_at?.slice(0, 10) || new Date().toISOString().slice(0, 10),
        lesson_id: item.lesson_id,
        file_url: item.file_path,
        file_name: item.file_path?.split("/").pop() ?? null,
      })
      .select("id")
      .single();
    if (error) throw error;
    const { error: linkErr } = await supabase.from("proof_students").insert({ proof_id: proof.id, student_id: item.student_id });
    if (linkErr) throw linkErr;
    if (lesson?.goal_id) await supabase.from("proof_goals").insert({ proof_id: proof.id, goal_id: lesson.goal_id });
  } else if (item.kind === "sken") {
    const p = item.payload as SkenPayload;
    const lesson = lessons.get(item.lesson_id ?? "");
    const today = new Date().toISOString().slice(0, 10);
    for (const [i, path] of p.file_paths.entries()) {
      const { data: proof, error } = await supabase
        .from("proofs_of_learning")
        .insert({
          teacher_id: teacherId,
          title: p.file_paths.length > 1 ? `${p.title} (${i + 1}/${p.file_paths.length})` : p.title,
          type: "camera",
          note: p.note,
          date: today,
          lesson_id: item.lesson_id,
          file_url: path,
          file_name: path.split("/").pop() ?? null,
        })
        .select("id")
        .single();
      if (error) throw error;
      const { error: linkErr } = await supabase.from("proof_students").insert({ proof_id: proof.id, student_id: item.student_id });
      if (linkErr) throw linkErr;
      if (lesson?.goal_id) await supabase.from("proof_goals").insert({ proof_id: proof.id, goal_id: lesson.goal_id });
    }
  }
  const { error } = await supabase
    .from("pending_items")
    .update({
      status: "approved",
      decided_at: new Date().toISOString(),
      student_id: item.kind === "hlas" ? (item.payload as HlasPayload).student_ids[0] : item.student_id,
      payload: item.payload as never,
    })
    .eq("id", item.id);
  if (error) throw error;
}

function invalidateAll(queryClient: ReturnType<typeof useQueryClient>) {
  for (const key of ["pending_items", "exit_tickets", "criterion_levels", "student_levels", "proofs", "evidence_feed"]) {
    queryClient.invalidateQueries({ queryKey: [key] });
  }
}

/** Approve one or several items, each with the teacher's edits. Returns how many failed. */
export function useApprovePending() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ items, lessons }: { items: PendingItem[]; lessons: Map<string, PendingLesson> }) => {
      const failed: { id: string; error: string }[] = [];
      for (const item of items) {
        try {
          await approveItem(user!.id, item, lessons);
        } catch (e) {
          failed.push({ id: item.id, error: e instanceof Error ? e.message : "Nepodařilo se uložit." });
        }
      }
      return failed;
    },
    onSettled: () => invalidateAll(queryClient),
  });
}

export function useDiscardPending() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (ids: string[]) => {
      const { error } = await supabase.from("pending_items").update({ status: "discarded", decided_at: new Date().toISOString() }).in("id", ids);
      if (error) throw error;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["pending_items"] }),
  });
}

async function uploadPage(teacherId: string, page: PaperPage): Promise<{ path: string; url: string }> {
  const path = buildUploadPath(teacherId, page.name);
  const { error } = await supabase.storage.from("proof-files").upload(path, page.blob, { contentType: "image/jpeg" });
  if (error) throw error;
  const url = await createSignedUrl("proof-files", path, EDGE_FUNCTION_URL_TTL_SECONDS);
  if (!url) throw new Error("Fotku se nepodařilo připravit ke čtení.");
  return { path, url };
}

/** A filled-in propustka or book page: uploaded, read, and queued by the server. */
export async function readPaperPage(
  teacherId: string,
  page: PaperPage,
  context: { lessonId?: string | null; classId?: string | null },
): Promise<{ kind: string; qr: boolean; matched: boolean }> {
  const { path, url } = await uploadPage(teacherId, page);
  const { data, error } = await invokeAi<{ kind: string; qr?: boolean; matched?: boolean }>("read-paper", {
    body: { fileUrl: url, filePath: path, code: page.code, lessonId: context.lessonId ?? null, classId: context.classId ?? null },
  });
  if (error) throw error;
  return { kind: data.kind, qr: data.kind === "kniha" || !!data.qr, matched: data.kind === "kniha" || !!data.matched };
}

/** One page of a pupil's work: uploaded and read; queued later, grouped by pupil. */
export async function readScanPage(teacherId: string, page: PaperPage, context: { lessonId: string; classId?: string | null }): Promise<ScanPage> {
  const { path, url } = await uploadPage(teacherId, page);
  const { data, error } = await invokeAi<{ page: ScanPage }>("read-paper", {
    body: { mode: "sken", fileUrl: url, filePath: path, code: page.code, lessonId: context.lessonId, classId: context.classId ?? null },
  });
  if (error) throw error;
  return data.page;
}

/** Queue the pages of a scan: one proposed proof per pupil (or per unassigned page). */
export async function queueScan(
  teacherId: string,
  pages: ScanPage[],
  context: { lessonId: string; lessonTitle: string; classId?: string | null },
): Promise<number> {
  const groups = groupScanPages(pages);
  const rows = groups.map((g) => {
    const payload: SkenPayload = {
      file_paths: g.map((p) => p.file_path),
      title: g[0].summary || `Práce z lekce ${context.lessonTitle}`,
      note: "",
      read_name: g[0].read_name,
      unclear: g.map((p) => p.unclear).filter(Boolean).join(" "),
    };
    return {
      teacher_id: teacherId,
      kind: "sken",
      source: "scan",
      payload: payload as never,
      file_path: g[0].file_path,
      student_id: g[0].student_id,
      lesson_id: context.lessonId,
      class_id: context.classId ?? null,
      needs_review: !g[0].student_id || !!g[0].read_name,
    };
  });
  if (rows.length === 0) return 0;
  const { error } = await supabase.from("pending_items").insert(rows);
  if (error) throw error;
  return rows.length;
}

/** A voice note from the lesson: uploaded, transcribed and proposed on the server, then queued. */
export async function queueVoiceNote(
  teacherId: string,
  audio: File,
  context: { lessonId: string; classId?: string | null; studentIds: string[] },
): Promise<void> {
  const path = buildUploadPath(teacherId, audio.name || "nahravka.webm");
  const { error } = await supabase.storage.from("proof-files").upload(path, audio, { contentType: audio.type || "audio/webm" });
  if (error) throw error;
  const { error: aiError } = await invokeAi("transcribe", {
    body: { filePath: path, mimeType: audio.type, lessonId: context.lessonId, classId: context.classId ?? null, studentIds: context.studentIds },
  });
  if (aiError) throw aiError;
}
