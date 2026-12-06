import { createClient } from "@supabase/supabase-js";
import { BadRequest } from "./http.js";

/**
 * A QR session pupils open without logging in (/s/:token): the online
 * propustka and, from phase 9, photos of their work. Checked here with the
 * service role — the token exists, is still open and in time — together with
 * the lesson, its criteria and the pupils of the session's class.
 */
function admin() {
  return createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
}

export async function openSession(token: string) {
  if (!/^[0-9a-f]{32,128}$/.test(token)) throw new BadRequest("Kód propustky není platný.");
  const db = admin();
  const { data: session } = await db
    .from("self_assessment_sessions")
    .select("id, teacher_id, lesson_id, class_id, kind, expires_at, closed_at")
    .eq("token", token)
    .maybeSingle();
  if (!session) throw new BadRequest("Kód propustky není platný.");
  if (session.closed_at || new Date(session.expires_at) < new Date()) {
    throw new BadRequest("Tahle propustka už je uzavřená.");
  }

  const { data: lesson } = await db
    .from("lessons")
    .select("id, title, class_id, teacher_id, lesson_goals(educational_goals(title, pupil_text, evaluation_criteria(id, pupil_text, teacher_text, description, scale, level_scale, position, sort_order)))")
    .eq("id", session.lesson_id)
    .eq("teacher_id", session.teacher_id)
    .single();
  if (!lesson) throw new BadRequest("Lekce k propustce už neexistuje.");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const goal = (lesson as any).lesson_goals?.[0]?.educational_goals;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const criteria = ((goal?.evaluation_criteria ?? []) as any[]).sort(
    (a, b) => (a.position ?? a.sort_order + 1) - (b.position ?? b.sort_order + 1),
  );

  const { data: links } = await db
    .from("class_students")
    .select("students(id, first_name, last_name, teacher_id)")
    // Each class has its own QR (v3 kap. 5.3); old sessions fall back to the lesson's home class.
    .eq("class_id", session.class_id ?? lesson.class_id);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pupils = ((links ?? []) as any[])
    .map((l) => l.students)
    .filter((s) => s && s.teacher_id === session.teacher_id)
    .sort((a, b) => a.first_name.localeCompare(b.first_name, "cs") || a.last_name.localeCompare(b.last_name, "cs"));

  return { db, session, lesson, goal, criteria, pupils };
}

