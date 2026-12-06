import { levelCodes, pupilSentence, type ScaleCode } from "@/constants/scales";
import type { ExitTicketTemplate } from "@/lib/lessons";

/**
 * Printed materials (zadání v3 kap. 5.9): pure helpers shared by the
 * propustka, the progress book, the assessment sheet and the island map.
 * Nothing here calls AI; everything comes from the lesson data.
 */

/** An approved individualization as the print needs it. */
export interface PrintIndividual {
  student_id: string;
  lesson_id: string;
  goal_pupil: string;
  criteria: { criterion_id: string; pupil_text?: string; teacher_text?: string; scale_texts?: Record<string, string> }[];
}

export interface TemplateCriterion {
  id: string;
  pupil: string;
  scale: Record<string, string>;
  level_scale: ScaleCode;
}

export interface PrintTemplate {
  goal: string;
  criteria: TemplateCriterion[];
  /** True when the pupil's own approved criteria replaced the shared ones. */
  individual: boolean;
}

/**
 * The pupil's version of a sheet: the shared template with the pupil's own
 * approved goal, criterion wording and step sentences laid over it.
 */
export function pupilTemplate(shared: Omit<PrintTemplate, "individual">, own: PrintIndividual | null | undefined): PrintTemplate {
  if (!own) return { ...shared, individual: false };
  const byId = new Map(own.criteria.map((c) => [c.criterion_id, c]));
  return {
    goal: own.goal_pupil?.trim() || shared.goal,
    criteria: shared.criteria.map((c) => {
      const o = byId.get(c.id);
      if (!o) return c;
      const scale = { ...c.scale };
      for (const [code, text] of Object.entries(o.scale_texts ?? {})) if (text?.trim()) scale[code] = text.trim();
      return { ...c, pupil: o.pupil_text?.trim() || o.teacher_text?.trim() || c.pupil, scale };
    }),
    individual: true,
  };
}

/** The shared template of a lesson, criteria keyed by id so individual versions can be laid over it. */
export function sharedTemplate(
  goal: { pupil_text?: string | null; title?: string | null } | null,
  criteria: { id: string; pupil_text?: string | null; teacher_text?: string | null; description?: string | null; level_scale?: ScaleCode | null; scale?: unknown }[],
): Omit<PrintTemplate, "individual"> {
  return {
    goal: goal?.pupil_text || goal?.title || "",
    criteria: criteria.map((c) => ({
      id: c.id,
      pupil: c.pupil_text || c.teacher_text || c.description || "",
      level_scale: c.level_scale ?? "jctu",
      scale: Object.fromEntries(
        levelCodes(c.level_scale).map((code) => [code, pupilSentence(c.level_scale, code, c.scale as Record<string, string> | null)]),
      ),
    })),
  };
}

/** The editable print template of the lesson page, with the criterion ids kept. */
export function withIds(template: ExitTicketTemplate, ids: string[]): Omit<PrintTemplate, "individual"> {
  return { goal: template.goal, criteria: template.criteria.map((c, i) => ({ ...c, id: ids[i] })) };
}

/** Words on the sheet that follow the teacher's choice of addressing pupils (ty / vy). */
export function pupilWords(address: "ty" | "vy") {
  const vy = address === "vy";
  return {
    tick: vy ? "U každého řádku zaškrtněte jedno políčko." : "U každého řádku zaškrtni jedno políčko.",
    steps: vy ? "Vybarvěte schod, na kterém teď jste." : "Vybarvi schod, na kterém teď jsi.",
    nextGoal: vy ? "Váš cíl na příště" : "Můj cíl na příště",
    nextGoalHint: vy
      ? "Co se chcete v tomhle tématu naučit dál a jak poznáte, že se vám to daří?"
      : "Co se chci v tomhle tématu naučit dál a jak poznám, že se mi to daří?",
  };
}

/** The line under every pupil sheet. */
export const NOT_GRADED = "Tohle se neznámkuje. Pomůže mi to připravit další hodinu.";

/** The URL in a sheet's QR code; phase 8 reads the code back from it. */
export function sheetUrl(code: string, origin = typeof window !== "undefined" ? window.location.origin : ""): string {
  return `${origin}/q/${code}`;
}

/** The sheet code in a scanned QR text (`…/q/<code>`), or null. */
export function codeFromQr(text: string): string | null {
  const m = /\/q\/([a-z0-9]{6,32})\b/i.exec(text.trim());
  return m ? m[1].toLowerCase() : null;
}

/** Key of a sheet for matching the codes the database returns. */
export function sheetKey(studentId: string, lessonIds: string[]): string {
  return `${studentId}:${[...lessonIds].sort().join(",")}`;
}

export interface BookLesson {
  id: string;
  topic: string;
}

export type BookPage<T extends BookLesson> = { topic: string; lessons: T[]; topicEnd: boolean };

/**
 * Inner pages of the progress book: lessons grouped by topic in the given
 * order, at most two per page. Every topic ends with a box for the pupil's
 * own goal (New Taxonomy level 5), so its last page holds one lesson and the
 * box — a topic with an even number of lessons ends 2, …, 1, 1 + box.
 */
export function bookPages<T extends BookLesson>(lessons: T[]): BookPage<T>[] {
  const topics: { topic: string; lessons: T[] }[] = [];
  for (const l of lessons) {
    const topic = l.topic?.trim() || "Bez tématu";
    const last = topics[topics.length - 1];
    if (last && last.topic === topic) last.lessons.push(l);
    else topics.push({ topic, lessons: [l] });
  }
  const pages: BookPage<T>[] = [];
  for (const t of topics) {
    const n = t.lessons.length;
    // Pairs, then the last lesson alone with the goal box.
    for (let i = 0; i < n - 1; i += 2) {
      const pair = t.lessons.slice(i, Math.min(i + 2, n - 1));
      pages.push({ topic: t.topic, lessons: pair, topicEnd: false });
    }
    pages.push({ topic: t.topic, lessons: [t.lessons[n - 1]], topicEnd: true });
  }
  return pages;
}

/**
 * Where the islands of the progress map sit, in a 0–100 × 0–100 box: a
 * winding path row by row (left to right, then right to left), so the order
 * reads like a board game.
 */
export function islandPositions(count: number, perRow = 4): { x: number; y: number }[] {
  if (count <= 0) return [];
  const rows = Math.ceil(count / perRow);
  // The title sits in the top 16 %; rows share the rest evenly.
  const top = 18;
  const height = 78;
  return Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / perRow);
    const inRow = i % perRow;
    const cols = Math.min(perRow, count - row * perRow);
    const col = row % 2 === 0 ? inRow : cols - 1 - inRow;
    const span = perRow === 1 ? 0 : 76 / (perRow - 1);
    const start = 12 + ((perRow - cols) * span) / 2;
    const x = cols === 1 && perRow === 1 ? 50 : start + col * span;
    const y = top + ((row + 0.5) * height) / rows;
    // A small wobble so the path does not look like a table.
    return { x, y: y + (i % 2 === 0 ? -2.5 : 2.5) };
  });
}

/** Islands per row so rows come out even: 4 → one row, 6 → 3 + 3, 10 → 4 + 4 + 2. */
export function islandsPerRow(count: number): number {
  if (count <= 4) return Math.max(1, count);
  return Math.min(5, Math.ceil(count / Math.ceil(count / 4)));
}

/** An SVG path through the island centres with soft curves. */
export function islandPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return "";
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const mx = (a.x + b.x) / 2;
    d += ` Q ${mx} ${a.y} ${mx} ${(a.y + b.y) / 2} T ${b.x} ${b.y}`;
  }
  return d;
}

/** The text on an island: the teacher's short version, else the pupil goal. */
export function islandText(lesson: { island_text?: string | null; title: string }, pupilGoal: string | null | undefined): string {
  return lesson.island_text?.trim() || pupilGoal?.trim() || lesson.title;
}

/** What the book and the map need to choose and order a class's lessons. */
export interface ChoosableLesson {
  subject_id: string | null;
  subject: string;
  topic: string;
  month: string | null;
  position: number | null;
  lessonStatus: string;
  added_at: string;
  title: string;
}

/**
 * Lessons for the progress book or the island map: ready lessons of the
 * class, optionally one subject, school months of the period, one topic, and
 * — for supplementary pages — only those added to the class from a date.
 * Ordered by subject, month, then position in the class's plan.
 */
export function chooseLessons<T extends ChoosableLesson>(
  lessons: T[],
  opts: { subjectId?: string | null; months?: string[] | null; topic?: string | null; from?: string | null; monthOrder: (m: string | null) => number },
): T[] {
  return lessons
    .filter((l) => l.lessonStatus !== "draft")
    .filter((l) => !opts.subjectId || l.subject_id === opts.subjectId)
    .filter((l) => !opts.months || !l.month || opts.months.includes(l.month))
    .filter((l) => !opts.topic || (l.topic?.trim() || "") === opts.topic)
    .filter((l) => !opts.from || l.added_at.slice(0, 10) >= opts.from)
    .sort(
      (a, b) =>
        a.subject.localeCompare(b.subject, "cs") ||
        opts.monthOrder(a.month) - opts.monthOrder(b.month) ||
        (a.position ?? 999) - (b.position ?? 999) ||
        a.title.localeCompare(b.title, "cs"),
    );
}
