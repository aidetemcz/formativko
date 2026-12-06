import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { webHandler } from "./_lib/handler.js";
import { BadRequest, errorResponse, field, json, requireUser } from "./_lib/http.js";
import { matchPupil, type NamedPupil } from "./_lib/name-match.js";
import { structuredCompletion } from "./_lib/llm.js";
import {
  READ_SCAN_PAGE_SCHEMA,
  readBookPagePrompt,
  readBookPageSchema,
  readExitTicketPrompt,
  readExitTicketSchema,
  readScanPagePrompt,
  type ReadBookPageOutput,
  type ReadExitTicketOutput,
  type ReadScanPageOutput,
} from "./_lib/prompts.js";
import { isOwnSignedStorageUrl } from "./_lib/storage-url.js";
import { isLevelCode, type ScaleCode } from "../src/constants/scales.js";
import { monthOrder } from "../src/constants/schoolYear.js";
import { joinPupilLines, type KnihaPayload, type PropustkaPayload } from "../src/lib/pending.js";

/**
 * Reads one photographed page of paper (zadání v3 kap. 5.10) and puts a
 * proposal in the "Ke schválení" queue; nothing is stored as a proof or a
 * level until the teacher approves it.
 *
 * The browser reads the sheet's QR code first and sends its code: the code
 * names the pupil, the lesson(s) and the class, so the model reads only the
 * ticked steps and the pupil's lines and never a name. Without a QR (older
 * sheets, blank ones) the model reads the name, the server matches it to the
 * class and the item is marked for a careful look.
 *
 * mode "sken" (a page of a pupil's work) returns whose page it is and what it
 * shows; the browser groups the pages by pupil and queues one proof each.
 */
export const config = { maxDuration: 60 };

type Db = SupabaseClient;

interface Criterion {
  id: string;
  pupil_text: string | null;
  teacher_text: string | null;
  description: string;
  level_scale: ScaleCode;
  position: number | null;
  sort_order: number;
}

interface LessonRow {
  id: string;
  title: string;
  month: string | null;
  criteria: Criterion[];
}

async function loadLessons(db: Db, teacherId: string, ids: string[]): Promise<LessonRow[]> {
  const { data } = await db
    .from("lessons")
    .select(
      "id, title, month, lesson_goals(educational_goals(evaluation_criteria(id, pupil_text, teacher_text, description, level_scale, position, sort_order)))",
    )
    .in("id", ids)
    .eq("teacher_id", teacherId);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return ((data ?? []) as any[]).map((l) => ({
    id: l.id,
    title: l.title,
    month: l.month,
    criteria: [...((l.lesson_goals?.[0]?.educational_goals?.evaluation_criteria ?? []) as Criterion[])].sort(
      (a, b) => (a.position ?? a.sort_order + 1) - (b.position ?? b.sort_order + 1),
    ),
  }));
}

/** The pupil's own approved wording of the criteria, as printed on their sheet. */
async function pupilWording(db: Db, teacherId: string, studentId: string, lessonIds: string[]): Promise<Map<string, string>> {
  const { data } = await db
    .from("lesson_individualizations")
    .select("criteria")
    .eq("teacher_id", teacherId)
    .eq("student_id", studentId)
    .in("lesson_id", lessonIds)
    .not("approved_at", "is", null);
  const map = new Map<string, string>();
  for (const row of (data ?? []) as { criteria: { criterion_id: string; pupil_text?: string }[] }[]) {
    for (const c of row.criteria ?? []) if (c.pupil_text?.trim()) map.set(c.criterion_id, c.pupil_text.trim());
  }
  return map;
}

async function classPupils(db: Db, teacherId: string, classId: string | null): Promise<NamedPupil[]> {
  if (!classId) return [];
  const { data } = await db.from("class_students").select("students(id, first_name, last_name, nickname, teacher_id)").eq("class_id", classId);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return ((data ?? []) as any[]).map((l) => l.students).filter((s) => s?.teacher_id === teacherId);
}

/** The lesson's class when the browser did not say: the first class it is placed in. */
async function lessonClass(db: Db, lessonId: string): Promise<string | null> {
  const { data } = await db.from("lesson_classes").select("class_id").eq("lesson_id", lessonId).limit(1);
  return (data?.[0] as { class_id: string } | undefined)?.class_id ?? null;
}

function levelsOf(criteria: Criterion[], read: { number: number; level: string }[] | undefined): Record<string, string | null> {
  return Object.fromEntries(
    criteria.map((c, i) => {
      const v = read?.find((r) => r.number === i + 1)?.level;
      return [c.id, isLevelCode(c.level_scale, v) ? v : null];
    }),
  );
}

const scaleOf = (criteria: Criterion[]): ScaleCode => (criteria[0]?.level_scale === "eduvia" ? "eduvia" : "jctu");
const textOf = (c: Criterion, own: Map<string, string>) => own.get(c.id) || c.pupil_text || c.teacher_text || c.description;

export default webHandler(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return json(null);
  try {
    const user = await requireUser(req);
    const body = await req.json();
    const mode = body.mode === "sken" ? "sken" : "papir";
    const fileUrl = field(body.fileUrl, 2000);
    const filePath = field(body.filePath, 500);
    if (!isOwnSignedStorageUrl(fileUrl, process.env.SUPABASE_URL, "proof-files", user.id) || !filePath.startsWith(`${user.id}/`)) {
      throw new BadRequest("Neplatný odkaz na fotku.");
    }
    const code = typeof body.code === "string" && /^[a-z0-9]{6,32}$/i.test(body.code) ? body.code.toLowerCase() : null;
    const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
    const image = { type: "image_url" as const, image_url: { url: fileUrl } };

    // The sheet the QR names, if it is this teacher's.
    let sheet: { kind: string; student_id: string; class_id: string | null; lesson_ids: string[] } | null = null;
    if (code) {
      const { data } = await db
        .from("print_sheets")
        .select("kind, student_id, class_id, lesson_ids")
        .eq("code", code)
        .eq("teacher_id", user.id)
        .maybeSingle();
      sheet = data ?? null;
    }

    if (mode === "sken") {
      const lessonId = field(body.lessonId, 100);
      const [lesson] = await loadLessons(db, user.id, [lessonId]);
      if (!lesson) throw new BadRequest("Lekce nenalezena.");
      const classId = field(body.classId, 100) || (await lessonClass(db, lesson.id));
      const read = await structuredCompletion<ReadScanPageOutput>({
        system: readScanPagePrompt(
          lesson.title,
          lesson.criteria.map((c) => c.pupil_text || c.teacher_text || c.description),
        ),
        user: [{ type: "text", text: "Přečti tuto stránku." }, image],
        schema: READ_SCAN_PAGE_SCHEMA,
        temperature: 0,
      });
      const readName = (read.name ?? "").trim();
      const studentId = sheet?.student_id ?? (readName ? matchPupil(readName, await classPupils(db, user.id, classId)) : null);
      return json({
        page: {
          file_path: filePath,
          student_id: studentId,
          read_name: sheet ? "" : readName,
          continues: !studentId && !readName && !!read.continues,
          summary: (read.summary ?? "").trim(),
          unclear: (read.unclear ?? "").trim(),
        },
        classId,
      });
    }

    // A page of the progress book: the pupil and the lessons come from the QR.
    if (sheet?.kind === "kniha") {
      const lessons = await loadLessons(db, user.id, sheet.lesson_ids);
      if (lessons.length === 0) throw new BadRequest("Lekce z této stránky už neexistují.");
      // The order on the page: the class's plan (month, then position).
      const { data: placed } = await db
        .from("lesson_classes")
        .select("lesson_id, position")
        .eq("class_id", sheet.class_id)
        .in("lesson_id", sheet.lesson_ids);
      const pos = new Map(((placed ?? []) as { lesson_id: string; position: number | null }[]).map((p) => [p.lesson_id, p.position ?? 999]));
      lessons.sort((a, b) => monthOrder(a.month) - monthOrder(b.month) || (pos.get(a.id) ?? 999) - (pos.get(b.id) ?? 999) || a.title.localeCompare(b.title, "cs"));
      const own = await pupilWording(db, user.id, sheet.student_id, sheet.lesson_ids);
      const scale = scaleOf(lessons[0].criteria);
      const read = await structuredCompletion<ReadBookPageOutput>({
        system: readBookPagePrompt(
          lessons.map((l) => ({ title: l.title, criteria: l.criteria.map((c) => textOf(c, own)) })),
          scale,
        ),
        user: [{ type: "text", text: "Přečti tuto stránku knihy pokroku." }, image],
        schema: readBookPageSchema(scale),
        temperature: 0,
      });
      const payload: KnihaPayload = {
        entries: lessons.map((l, i) => {
          const e = read.entries?.find((x) => x.number === i + 1);
          return {
            lesson_id: l.id,
            levels: levelsOf(l.criteria, e?.criteria),
            date: (e?.date ?? "").trim(),
            pupil_comment: joinPupilLines(e?.helped ?? "", e?.work_on ?? ""),
          };
        }),
        own_goal: (read.own_goal ?? "").trim(),
        unclear: (read.unclear ?? "").trim(),
      };
      const { data: item, error } = await db
        .from("pending_items")
        .insert({
          teacher_id: user.id,
          kind: "kniha",
          source: "self_paper",
          payload,
          file_path: filePath,
          student_id: sheet.student_id,
          lesson_id: lessons[0].id,
          class_id: sheet.class_id,
          sheet_code: code,
        })
        .select("id")
        .single();
      if (error) throw error;
      return json({ itemId: item.id, kind: "kniha" });
    }

    // A propustka: from its QR, or without one for the lesson the teacher is on.
    const lessonId = sheet?.kind === "propustka" ? sheet.lesson_ids[0] : field(body.lessonId, 100);
    if (!lessonId) throw new BadRequest("List nemá QR kód. Nahrajte ho z lekce, ke které patří.");
    const [lesson] = await loadLessons(db, user.id, [lessonId]);
    if (!lesson) throw new BadRequest("Lekce nenalezena.");
    if (lesson.criteria.length === 0) throw new BadRequest("Lekce nemá kritéria.");
    const classId = sheet?.class_id ?? (field(body.classId, 100) || (await lessonClass(db, lesson.id)));
    const own = sheet ? await pupilWording(db, user.id, sheet.student_id, [lesson.id]) : new Map<string, string>();
    const scale = scaleOf(lesson.criteria);
    const read = await structuredCompletion<ReadExitTicketOutput>({
      system: readExitTicketPrompt(
        lesson.criteria.map((c) => textOf(c, own)),
        scale,
        !sheet,
      ),
      user: [{ type: "text", text: "Přečti tuto propustku." }, image],
      schema: readExitTicketSchema(scale),
      temperature: 0,
    });
    const readName = sheet ? "" : (read.name ?? "").trim();
    const studentId = sheet?.student_id ?? matchPupil(readName, await classPupils(db, user.id, classId));
    const payload: PropustkaPayload = {
      levels: levelsOf(lesson.criteria, read.criteria),
      pupil_comment: (read.pupil_comment ?? "").trim(),
      unclear: (read.unclear ?? "").trim(),
      ...(sheet ? {} : { read_name: readName }),
    };
    const { data: item, error } = await db
      .from("pending_items")
      .insert({
        teacher_id: user.id,
        kind: "propustka",
        source: "self_paper",
        payload,
        file_path: filePath,
        student_id: studentId,
        lesson_id: lesson.id,
        class_id: classId,
        sheet_code: sheet ? code : null,
        needs_review: !sheet,
      })
      .select("id")
      .single();
    if (error) throw error;
    return json({ itemId: item.id, kind: "propustka", matched: !!studentId, qr: !!sheet });
  } catch (e) {
    return errorResponse(e, "read-paper");
  }
});
