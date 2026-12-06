import { webHandler } from "./_lib/handler.js";
import { BadRequest, errorResponse, field, json } from "./_lib/http.js";
import { openSession } from "./_lib/pupil-session.js";
import { isLevelCode } from "../src/constants/scales.js";

/**
 * The online exit ticket pupils open from a QR code (/s/:token, zadání
 * kap. 2.3 and 4.3). There is no login and no public RLS policy: this
 * endpoint uses the service role after checking that the token exists, is
 * still open and not past its time, and it writes only for pupils of the
 * lesson's class and only on the lesson's own criteria.
 *
 * Pupils choose themselves from the class list shown as "Adam B." (rozhodnutí
 * 8.4); the full name and the nickname never leave the server.
 */
export const config = { maxDuration: 30 };


export default webHandler(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return json(null);
  try {
    const body = await req.json();
    const { db, session, lesson, goal, criteria, pupils } = await openSession(field(body.token, 200));

    if (body.action === "load") {
      return json({
        kind: session.kind === "evidence_only" ? "evidence_only" : "self_assessment",
        lesson: { title: lesson.title, goal: goal?.pupil_text || goal?.title || "" },
        criteria: criteria.map((c) => ({
          id: c.id,
          text: c.pupil_text || c.teacher_text || c.description,
          scale: c.scale ?? null,
          level_scale: c.level_scale ?? "jctu",
        })),
        pupils: pupils.map((p) => ({ id: p.id, label: p.last_name ? `${p.first_name} ${p.last_name.charAt(0)}.` : p.first_name })),
      });
    }

    // The chosen pupil's own approved individual goal and criteria (phase 6).
    // Asked only after the pupil picks a name, so classmates never see who
    // has individual criteria.
    if (body.action === "pupil") {
      const pupil = pupils.find((p) => p.id === body.studentId);
      if (!pupil) throw new BadRequest("Vyber prosím své jméno ze seznamu.");
      const { data: ind } = await db
        .from("lesson_individualizations")
        .select("goal_pupil, criteria")
        .eq("lesson_id", lesson.id)
        .eq("student_id", pupil.id)
        .eq("teacher_id", session.teacher_id)
        .not("approved_at", "is", null)
        .maybeSingle();
      const own = new Set(criteria.map((c) => c.id));
      const items = ((ind?.criteria ?? []) as { criterion_id: string; pupil_text?: string; teacher_text?: string; scale_texts?: Record<string, string> }[])
        .filter((c) => own.has(c.criterion_id));
      return json({
        goal: ind?.goal_pupil?.trim() || null,
        criteria: Object.fromEntries(
          items.map((c) => [c.criterion_id, { text: c.pupil_text?.trim() || c.teacher_text?.trim() || null, scale: c.scale_texts ?? null }]),
        ),
      });
    }

    if (body.action !== "submit") throw new BadRequest("Neznámý požadavek.");
    if (session.kind === "evidence_only") throw new BadRequest("Tenhle kód je jen na fotky prací.");
    const pupil = pupils.find((p) => p.id === body.studentId);
    if (!pupil) throw new BadRequest("Vyber prosím své jméno ze seznamu.");
    const levels = (body.levels ?? {}) as Record<string, string>;
    const rows = criteria
      .filter((c) => isLevelCode(c.level_scale, levels[c.id]))
      .map((c) => ({ criterion_id: c.id, level: levels[c.id] }));
    if (rows.length === 0) throw new BadRequest("Vyber prosím u kritérií, jak se ti daří.");

    const { data: ticket, error } = await db
      .from("exit_tickets")
      .insert({
        teacher_id: session.teacher_id,
        lesson_id: lesson.id,
        student_id: pupil.id,
        source: "self_qr",
        pupil_comment: field(body.comment, 1000),
      })
      .select("id")
      .single();
    if (error) throw error;

    const { error: levelErr } = await db.from("criterion_assessments").insert(
      rows.map((r) => ({
        ...r,
        teacher_id: session.teacher_id,
        student_id: pupil.id,
        source: "self_qr",
        lesson_id: lesson.id,
        exit_ticket_id: ticket.id,
      })),
    );
    if (levelErr) throw levelErr;
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e, "self-assessment");
  }
});
