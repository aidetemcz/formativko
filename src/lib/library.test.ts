import { describe, expect, it } from "vitest";
import { filterLessons, groupLessons, libraryRows, sharedClassesSentence, type LibraryLesson, type LibraryPlacement } from "./library";

const place = (cls: string, status: "planned" | "taught" = "planned", position = 1): LibraryPlacement => ({
  id: `p-${cls}`,
  class_id: cls,
  course_id: null,
  status,
  taught_on: null,
  position,
  classes: { id: cls, name: cls.toUpperCase() },
  courses: null,
});

const lesson = (id: string, patch: Partial<LibraryLesson> = {}): LibraryLesson => ({
  id,
  title: `Lekce ${id}`,
  topic: "",
  month: "září",
  status: "ready",
  subject_id: "prv",
  subjects: { id: "prv", name: "Prvouka" },
  courses: { id: "c", name: "Prvouka 4.A" },
  lesson_goals: [{ educational_goals: { title: "Žák popíše rostlinu.", pupil_text: "Učím se popsat rostlinu.", mk_level: 2, evaluation_criteria: [] } }],
  lesson_classes: [],
  ...patch,
});

const lessons = [
  lesson("a", { topic: "Rostliny", lesson_classes: [place("4a", "taught", 2), place("4b")] }),
  lesson("b", { topic: "Živočichové", lesson_classes: [place("4a", "planned", 1)] }),
  lesson("c", { subject_id: "m", subjects: { id: "m", name: "Matematika" }, topic: "", courses: null }),
];

describe("lesson library", () => {
  it("shows a lesson once in every class it is used in, in the class's order", () => {
    const groups = groupLessons(lessons, "tridy");
    expect(groups.map((g) => g.title)).toEqual(["4A", "4B", "Bez třídy"]);
    expect(groups[0].cards.map((c) => c.lesson.id)).toEqual(["b", "a"]);
    expect(groups[0].cards[1].placement?.status).toBe("taught");
  });

  it("groups by topic, falling back to the plan name", () => {
    const groups = groupLessons(lessons, "temata");
    expect(groups.map((g) => g.title)).toEqual(["Rostliny", "Živočichové", "Bez tématu"]);
  });

  it("groups by subject", () => {
    expect(groupLessons(lessons, "predmety").map((g) => g.title)).toEqual(["Matematika", "Prvouka"]);
  });

  it("filters by class and by status in that class", () => {
    expect(filterLessons(lessons, { classId: "4b" }).map((l) => l.id)).toEqual(["a"]);
    expect(filterLessons(lessons, { status: "taught" }).map((l) => l.id)).toEqual(["a"]);
    expect(filterLessons(lessons, { classId: "4b", status: "taught" })).toEqual([]);
  });

  it("finds a lesson by its goal, without accents", () => {
    expect(filterLessons(lessons, { query: "rostlinu" }).map((l) => l.id)).toEqual(["a", "b", "c"]);
    expect(filterLessons(lessons, { query: "zivocich" }).map((l) => l.id)).toEqual(["b"]);
  });

  it("filters by several chips at once and builds table rows", () => {
    expect(filterLessons(lessons, { classIds: ["4a", "4b"] }).map((l) => l.id).sort()).toEqual(["a", "b"]);
    const rows = libraryRows(lessons, { classIds: ["4b"] });
    expect(rows.map((r) => r.placement?.class_id)).toEqual(["4b"]);
    const all = libraryRows(lessons, {}, "-nazev").map((r) => r.lesson.title);
    expect(all).toEqual([...all].sort((a, b) => b.localeCompare(a, "cs", { numeric: true })));
  });

  it("says when a lesson is shared by several classes", () => {
    expect(sharedClassesSentence(["4.B", "4.A"])).toBe("Lekci používáte ve 2 třídách: 4.A, 4.B");
    expect(sharedClassesSentence(["4.A"])).toBeNull();
  });
});
