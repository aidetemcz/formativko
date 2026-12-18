import { monthOrder } from "@/constants/schoolYear";

/**
 * The lesson library (zadání v3 kap. 5.3): every lesson of the teacher, in
 * whichever classes it is used, grouped by class, topic or subject.
 */

export type LessonClassStatus = "planned" | "taught";

export interface LibraryPlacement {
  id: string;
  class_id: string;
  course_id: string | null;
  status: LessonClassStatus;
  taught_on: string | null;
  position: number | null;
  classes: { id: string; name: string; grade?: string | null } | null;
  courses: { id: string; name: string } | null;
}

export interface LibraryLesson {
  id: string;
  title: string;
  topic: string;
  month: string | null;
  status: string;
  subject_id: string | null;
  subjects: { id: string; name: string } | null;
  /** The plan the lesson was created in; its name stands in for a missing topic. */
  courses: { id: string; name: string } | null;
  lesson_goals?: {
    educational_goals: { title: string; pupil_text: string | null; mk_level: number | null; evaluation_criteria: { id: string }[] } | null;
  }[];
  lesson_classes: LibraryPlacement[];
}

export type LibraryGrouping = "tridy" | "temata" | "predmety";

export const GROUPING_LABELS: Record<LibraryGrouping, string> = {
  tridy: "Třídy",
  temata: "Témata",
  predmety: "Předměty",
};

export interface LibraryFilters {
  classId?: string;
  subjectId?: string;
  month?: string;
  status?: LessonClassStatus;
  /** Several chips at once (the library's filter box); any of them matches. */
  classIds?: string[];
  subjectIds?: string[];
  months?: string[];
  statuses?: LessonClassStatus[];
  query?: string;
}

const listOf = <T,>(many: T[] | undefined, one: T | undefined): T[] => (many?.length ? many : one ? [one] : []);

/** One card: a lesson, and — when grouped by class — its placement in that class. */
export interface LibraryCard {
  key: string;
  lesson: LibraryLesson;
  placement: LibraryPlacement | null;
}

export interface LibraryGroup {
  key: string;
  title: string;
  cards: LibraryCard[];
}

export function goalOf(lesson: LibraryLesson) {
  return lesson.lesson_goals?.[0]?.educational_goals ?? null;
}

export function topicOf(lesson: LibraryLesson): string {
  return lesson.topic?.trim() || lesson.courses?.name?.trim() || "";
}

function fold(s: string): string {
  return s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

/** Placements that pass the class and status filters. */
function placementsFor(lesson: LibraryLesson, f: LibraryFilters): LibraryPlacement[] {
  const classes = listOf(f.classIds, f.classId);
  const statuses = listOf(f.statuses, f.status);
  return lesson.lesson_classes.filter(
    (p) => (classes.length === 0 || classes.includes(p.class_id)) && (statuses.length === 0 || statuses.includes(p.status)),
  );
}

export function filterLessons(lessons: LibraryLesson[], f: LibraryFilters): LibraryLesson[] {
  const q = fold(f.query?.trim() ?? "");
  const subjects = listOf(f.subjectIds, f.subjectId);
  const months = listOf(f.months, f.month).map((m) => m.toLowerCase());
  const byPlacement = listOf(f.classIds, f.classId).length > 0 || listOf(f.statuses, f.status).length > 0;
  return lessons.filter((l) => {
    if (subjects.length && !subjects.includes(l.subject_id ?? "")) return false;
    if (months.length && !months.includes((l.month ?? "").trim().toLowerCase())) return false;
    if (byPlacement && placementsFor(l, f).length === 0) return false;
    if (q) {
      const goal = goalOf(l);
      const text = fold([l.title, l.topic, goal?.title, goal?.pupil_text].filter(Boolean).join(" "));
      if (!text.includes(q)) return false;
    }
    return true;
  });
}

const byMonthThenTitle = (a: LibraryCard, b: LibraryCard) =>
  monthOrder(a.lesson.month) - monthOrder(b.lesson.month) || a.lesson.title.localeCompare(b.lesson.title, "cs");

export function groupLessons(lessons: LibraryLesson[], grouping: LibraryGrouping, f: LibraryFilters = {}): LibraryGroup[] {
  const groups = new Map<string, LibraryGroup>();
  const add = (key: string, title: string, card: LibraryCard) => {
    const g = groups.get(key) ?? { key, title, cards: [] };
    g.cards.push(card);
    groups.set(key, g);
  };

  for (const lesson of filterLessons(lessons, f)) {
    if (grouping === "tridy") {
      const placements = placementsFor(lesson, f);
      if (placements.length === 0) add("", "Bez třídy", { key: lesson.id, lesson, placement: null });
      for (const p of placements) {
        add(p.class_id, p.classes?.name ?? "Třída", { key: `${lesson.id}:${p.class_id}`, lesson, placement: p });
      }
    } else if (grouping === "temata") {
      const topic = topicOf(lesson);
      add(fold(topic), topic || "Bez tématu", { key: lesson.id, lesson, placement: null });
    } else {
      add(lesson.subject_id ?? "", lesson.subjects?.name ?? "Bez předmětu", { key: lesson.id, lesson, placement: null });
    }
  }

  return [...groups.values()]
    .map((g) => ({
      ...g,
      cards:
        grouping === "tridy"
          ? g.cards.sort(
              (a, b) =>
                (a.placement?.position ?? Number.MAX_SAFE_INTEGER) - (b.placement?.position ?? Number.MAX_SAFE_INTEGER) ||
                byMonthThenTitle(a, b),
            )
          : g.cards.sort(byMonthThenTitle),
    }))
    .sort((a, b) => (a.key === "" ? 1 : b.key === "" ? -1 : a.title.localeCompare(b.title, "cs", { numeric: true })));
}

/** One row of the library table: a lesson, with its placement when one class is picked. */
export interface LibraryRow {
  lesson: LibraryLesson;
  placement: LibraryPlacement | null;
  /** The classes it shows in (those passing the filter). */
  placements: LibraryPlacement[];
  /** When it was taught (the latest of the shown classes), else null. */
  taughtOn: string | null;
}

export type LibrarySort = "nazev" | "-nazev" | "datum" | "-datum";

/** The table of the library: one row per lesson, sorted by title or by date (month when not taught yet). */
export function libraryRows(lessons: LibraryLesson[], f: LibraryFilters = {}, sort: LibrarySort = "nazev"): LibraryRow[] {
  const oneClass = listOf(f.classIds, f.classId).length === 1;
  const rows = filterLessons(lessons, f).map((lesson) => {
    const placements = placementsFor(lesson, f).sort((a, b) => (a.classes?.name ?? "").localeCompare(b.classes?.name ?? "", "cs", { numeric: true }));
    const taught = placements.map((p) => p.taught_on).filter(Boolean).sort() as string[];
    return { lesson, placement: oneClass ? placements[0] ?? null : null, placements, taughtOn: taught.at(-1) ?? null };
  });
  const byTitle = (a: LibraryRow, b: LibraryRow) => a.lesson.title.localeCompare(b.lesson.title, "cs", { numeric: true });
  const byDate = (a: LibraryRow, b: LibraryRow) =>
    (a.taughtOn ?? "9999").localeCompare(b.taughtOn ?? "9999") || monthOrder(a.lesson.month) - monthOrder(b.lesson.month) || byTitle(a, b);
  const cmp = sort.endsWith("datum") ? byDate : byTitle;
  return rows.sort((a, b) => (sort.startsWith("-") ? -cmp(a, b) : cmp(a, b)));
}

/** "Lekci používáte ve 2 třídách: 4.A, 4.B" — or null for one class or none. */
export function sharedClassesSentence(names: string[]): string | null {
  if (names.length < 2) return null;
  const n = names.length;
  // "ve dvou, třech, čtyřech", but "v pěti…"
  const prep = n <= 4 ? "ve" : "v";
  return `Lekci používáte ${prep} ${n} třídách: ${[...names].sort((a, b) => a.localeCompare(b, "cs", { numeric: true })).join(", ")}`;
}
