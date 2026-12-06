import sharp from "sharp";
import { webHandler } from "./_lib/handler.js";
import { BadRequest, errorResponse, json } from "./_lib/http.js";
import { openSession } from "./_lib/pupil-session.js";
import type { FotoPayload } from "../src/lib/pending.js";

/**
 * A photo of their work a pupil sends through the lesson's QR (zadání v3
 * kap. 5.11), without logging in. The service role is used only after the
 * token, its time, the class and the pupil check out; there is no public
 * storage policy. Only images of a sensible size are taken, metadata (EXIF,
 * location) is dropped and the picture scaled down, then it lands in the
 * teacher's folder and waits in "Ke schválení".
 */
export const config = { maxDuration: 30 };

/** Photos per pupil and session. */
export const MAX_PHOTOS = 3;
const MAX_BYTES = 8 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];

export default webHandler(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return json(null);
  try {
    const form = await req.formData();
    const token = String(form.get("token") ?? "");
    const studentId = String(form.get("studentId") ?? "");
    const file = form.get("file");
    const { db, session, lesson, pupils } = await openSession(token);
    const pupil = pupils.find((p: { id: string }) => p.id === studentId);
    if (!pupil) throw new BadRequest("Vyber prosím své jméno ze seznamu.");
    if (!(file instanceof File) || file.size === 0) throw new BadRequest("Chybí fotka.");
    if (file.size > MAX_BYTES) throw new BadRequest("Fotka je moc velká.");
    if (file.type && !TYPES.includes(file.type)) throw new BadRequest("Pošli prosím fotku (obrázek).");

    const { count } = await db
      .from("pending_items")
      .select("id", { count: "exact", head: true })
      .eq("teacher_id", session.teacher_id)
      .eq("kind", "foto")
      .eq("student_id", pupil.id)
      .eq("payload->>session_id", session.id);
    if ((count ?? 0) >= MAX_PHOTOS) throw new BadRequest(`Poslat jde nejvýš ${MAX_PHOTOS} fotky.`);

    let image: Buffer;
    try {
      // rotate() applies the camera's orientation before the metadata goes.
      image = await sharp(Buffer.from(await file.arrayBuffer()))
        .rotate()
        .resize(1800, 1800, { fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 82 })
        .toBuffer();
    } catch {
      throw new BadRequest("Tohle není fotka, kterou umíme otevřít.");
    }

    const path = `${session.teacher_id}/zaci/${crypto.randomUUID()}.jpg`;
    const { error: upErr } = await db.storage.from("proof-files").upload(path, image, { contentType: "image/jpeg" });
    if (upErr) throw upErr;
    const payload: FotoPayload = { session_id: session.id, note: "" };
    const { error } = await db.from("pending_items").insert({
      teacher_id: session.teacher_id,
      kind: "foto",
      source: "pupil_upload",
      payload,
      file_path: path,
      student_id: pupil.id,
      lesson_id: lesson.id,
      class_id: session.class_id ?? lesson.class_id,
    });
    if (error) throw error;
    return json({ ok: true, left: MAX_PHOTOS - (count ?? 0) - 1 });
  } catch (e) {
    return errorResponse(e, "pupil-upload");
  }
});
