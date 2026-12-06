import { createClient } from "@supabase/supabase-js";
import { webHandler } from "./_lib/handler.js";
import { BadRequest, errorResponse, field, json, requireUser } from "./_lib/http.js";
import { structuredCompletion, transcribe } from "./_lib/llm.js";
import { voiceProposalPrompt, voiceProposalSchema, type VoiceProposalOutput } from "./_lib/prompts.js";
import { pseudonymize, type PseudonymPerson } from "../src/lib/pseudonym.js";
import { isLevelCode, type ScaleCode } from "../src/constants/scales.js";
import type { HlasPayload } from "../src/lib/pending.js";

/**
 * A teacher's voice note from the lesson (zadání v3 kap. 5.11): the audio is
 * transcribed in Czech, the pupils' names in the transcript are replaced by
 * nicknames straight away, and only then does a model propose the pupils, the
 * lesson's criterion and, when the teacher said one, a level. The proposal
 * goes to "Ke schválení"; nothing is stored as a proof until approved.
 *
 * The transcription model hears the names the teacher speaks; the help next
 * to the microphone says so and suggests speaking nicknames.
 */
export const config = { maxDuration: 60 };

const MAX_BYTES = 15 * 1024 * 1024;

interface Pupil extends PseudonymPerson {
  id: string;
  teacher_id: string;
}

export default webHandler(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return json(null);
  try {
    const user = await requireUser(req);
    const body = await req.json();
    const filePath = field(body.filePath, 500);
    if (!filePath.startsWith(`${user.id}/`) || filePath.includes("..")) throw new BadRequest("Neplatná nahrávka.");
    const lessonId = field(body.lessonId, 100);
    const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

    const { data: lesson } = await db
      .from("lessons")
      .select("id, title, lesson_goals(educational_goals(evaluation_criteria(id, pupil_text, teacher_text, description, level_scale, position, sort_order)))")
      .eq("id", lessonId)
      .eq("teacher_id", user.id)
      .maybeSingle();
    if (!lesson) throw new BadRequest("Lekce nenalezena.");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const criteria = [...(((lesson as any).lesson_goals?.[0]?.educational_goals?.evaluation_criteria ?? []) as any[])].sort(
      (a, b) => (a.position ?? a.sort_order + 1) - (b.position ?? b.sort_order + 1),
    );
    const scale: ScaleCode = criteria[0]?.level_scale === "eduvia" ? "eduvia" : "jctu";

    let classId = field(body.classId, 100) || null;
    if (!classId) {
      const { data } = await db.from("lesson_classes").select("class_id").eq("lesson_id", lesson.id).limit(1);
      classId = (data?.[0] as { class_id: string } | undefined)?.class_id ?? null;
    }
    const { data: links } = classId
      ? await db.from("class_students").select("students(id, first_name, last_name, nickname, teacher_id)").eq("class_id", classId)
      : { data: [] };
    const pupils = ((links ?? []) as unknown as { students: Pupil | null }[])
      .map((l) => l.students)
      .filter((s): s is Pupil => !!s && s.teacher_id === user.id);

    const { data: file, error: dlErr } = await db.storage.from("proof-files").download(filePath);
    if (dlErr || !file) throw new BadRequest("Nahrávku se nepodařilo načíst.");
    if (file.size > MAX_BYTES) throw new BadRequest("Nahrávka je příliš dlouhá. Zkuste kratší poznámku.");
    const mimeType = (field(body.mimeType, 100) || file.type || "audio/webm").split(";")[0];
    if (!mimeType.startsWith("audio/") && !mimeType.startsWith("video/webm")) throw new BadRequest("Soubor není nahrávka.");

    const spoken = await transcribe({ audio: Buffer.from(await file.arrayBuffer()), mimeType });
    // Names out before anything else sees the text.
    const transcript = pseudonymize(spoken, pupils);

    // Pupils the teacher picked in the lesson win over the model's guess.
    const chosen = (Array.isArray(body.studentIds) ? body.studentIds : []).filter((id: unknown) => pupils.some((p) => p.id === id)) as string[];
    let proposal: VoiceProposalOutput = { pupils: [], criterion_number: 0, level: "", note: "" };
    if (transcript) {
      proposal = await structuredCompletion<VoiceProposalOutput>({
        system: voiceProposalPrompt({
          lessonTitle: lesson.title,
          criteria: criteria.map((c) => c.teacher_text || c.pupil_text || c.description),
          scale,
          nicknames: pupils.map((p) => p.nickname).filter(Boolean),
        }),
        user: transcript,
        schema: voiceProposalSchema(scale),
        temperature: 0,
      });
    }
    const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
    const proposed = (proposal.pupils ?? [])
      .map((n) => pupils.find((p) => p.nickname && fold(p.nickname) === fold(n))?.id)
      .filter((id): id is string => !!id);
    const studentIds = chosen.length > 0 ? chosen : [...new Set(proposed)];
    const criterion = criteria[(proposal.criterion_number ?? 0) - 1] ?? null;

    const payload: HlasPayload = {
      transcript,
      student_ids: studentIds,
      criterion_id: criterion?.id ?? null,
      level: criterion && isLevelCode(criterion.level_scale, proposal.level) ? proposal.level : null,
      note: (proposal.note ?? "").trim(),
    };
    const { data: item, error } = await db
      .from("pending_items")
      .insert({
        teacher_id: user.id,
        kind: "hlas",
        source: "voice",
        payload,
        file_path: filePath,
        student_id: studentIds[0] ?? null,
        lesson_id: lesson.id,
        class_id: classId,
        needs_review: chosen.length === 0,
      })
      .select("id")
      .single();
    if (error) throw error;
    return json({ itemId: item.id, pupils: studentIds.length, empty: !transcript });
  } catch (e) {
    return errorResponse(e, "transcribe");
  }
});
