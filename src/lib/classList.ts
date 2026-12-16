/**
 * The classes page (variant B of the teacher's Claude Design canvas,
 * 11. 12. 2026): one row per class with pupils, subjects, taught lessons and
 * how many of them have evidence of learning, and one search over classes,
 * pupils and subjects. Pure, so it is tested without the database.
 */

export interface ClassListInput {
  /** Active classes; archived ones are apart in `archived`. */
  classes: { id: string; name: string }[];
  archived?: { id: string; name: string }[];
  /** Pupils of each class. */
  pupils: { class_id: string; student: { id: string; first_name: string; last_name: string } }[];
  /** Plans (courses) of each class with their subject's name. */
  subjects: { class_id: string; name: string }[];
  /** Lessons marked "probráno" in a class. */
  taught: { class_id: string; lesson_id: string; at: string | null }[];
  /** Evidence tied to a lesson: a proof or a level, with the pupil it is about. */
  evidence: { lesson_id: string; student_id: string; at: string }[];
}

export interface ClassRow {
  id: string;
  name: string;
  pupils: number;
  subjects: string[];
  taught: number;
  /** Taught lessons with at least one proof or level of a pupil of this class. */
  withEvidence: number;
  /** Latest lesson taught or evidence recorded, ISO. */
  lastActivity: string | null;
}

export function classRows(input: ClassListInput): ClassRow[] {
  const pupilsOf = new Map<string, Set<string>>();
  for (const p of input.pupils) {
    if (!pupilsOf.has(p.class_id)) pupilsOf.set(p.class_id, new Set());
    pupilsOf.get(p.class_id)!.add(p.student.id);
  }
  const evidenceByLesson = new Map<string, { student_id: string; at: string }[]>();
  for (const e of input.evidence) {
    if (!evidenceByLesson.has(e.lesson_id)) evidenceByLesson.set(e.lesson_id, []);
    evidenceByLesson.get(e.lesson_id)!.push(e);
  }
  return input.classes
    .map((c) => {
      const members = pupilsOf.get(c.id) ?? new Set<string>();
      const lessons = [...new Set(input.taught.filter((t) => t.class_id === c.id).map((t) => t.lesson_id))];
      let last: string | null = null;
      const later = (at: string | null) => {
        if (at && (!last || at > last)) last = at;
      };
      input.taught.filter((t) => t.class_id === c.id).forEach((t) => later(t.at));
      let withEvidence = 0;
      for (const lessonId of lessons) {
        const own = (evidenceByLesson.get(lessonId) ?? []).filter((e) => members.has(e.student_id));
        if (own.length) withEvidence += 1;
        own.forEach((e) => later(e.at));
      }
      const subjects = [...new Set(input.subjects.filter((s) => s.class_id === c.id).map((s) => s.name))].sort((a, b) => a.localeCompare(b, "cs"));
      return { id: c.id, name: c.name, pupils: members.size, subjects, taught: lessons.length, withEvidence, lastActivity: last };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "cs", { numeric: true }));
}

export function fold(s: string): string {
  return s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

export interface PupilHit {
  id: string;
  name: string;
  className: string;
}

export interface ClassHit {
  row: ClassRow;
  /** Why the class shows: "předmět Matematika", "žák Matěj Novák"; empty when its name matched. */
  reasons: string[];
}

/** Search by class name, pupil name or subject, without accents. */
export function searchClasses(rows: ClassRow[], input: Pick<ClassListInput, "pupils">, query: string): { pupils: PupilHit[]; classes: ClassHit[] } {
  const q = fold(query.trim());
  if (!q) return { pupils: [], classes: rows.map((row) => ({ row, reasons: [] })) };
  const nameOf = new Map(rows.map((r) => [r.id, r.name]));
  const pupils: PupilHit[] = [];
  const pupilReasons = new Map<string, string[]>();
  for (const p of input.pupils) {
    const name = `${p.student.first_name} ${p.student.last_name}`.trim();
    if (!fold(name).includes(q) || !nameOf.has(p.class_id)) continue;
    pupils.push({ id: p.student.id, name, className: nameOf.get(p.class_id)! });
    if (!pupilReasons.has(p.class_id)) pupilReasons.set(p.class_id, []);
    pupilReasons.get(p.class_id)!.push(name);
  }
  pupils.sort((a, b) => a.name.localeCompare(b.name, "cs"));
  const classes: ClassHit[] = [];
  for (const row of rows) {
    const reasons: string[] = [];
    const subjects = row.subjects.filter((s) => fold(s).includes(q));
    if (subjects.length) reasons.push(`${subjects.length > 1 ? "předměty" : "předmět"} ${subjects.join(", ")}`);
    const names = pupilReasons.get(row.id) ?? [];
    if (names.length) reasons.push(`${names.length > 1 ? "žáci" : "žák"} ${names.join(", ")}`);
    if (fold(row.name).includes(q) || reasons.length) classes.push({ row, reasons });
  }
  return { pupils, classes };
}

/** "dnes", "včera", else "2. 12.". */
export function lastActivityLabel(iso: string | null, today = new Date()): string {
  if (!iso) return "–";
  const d = new Date(iso);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(today) - day(d)) / 86_400_000);
  if (diff <= 0) return "dnes";
  if (diff === 1) return "včera";
  return `${d.getDate()}. ${d.getMonth() + 1}.`;
}
