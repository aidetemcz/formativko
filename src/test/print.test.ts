import { describe, expect, it } from "vitest";
import { bookPages, chooseLessons, codeFromQr, islandPositions, islandsPerRow, islandText, pupilTemplate, sheetKey, sheetUrl } from "@/lib/print";
import { monthOrder } from "@/constants/schoolYear";

const shared = {
  goal: "Učím se popsat rostlinu.",
  criteria: [
    { id: "c1", pupil: "Ukážu kořen.", level_scale: "jctu" as const, scale: { J: "a", C: "b", T: "c", U: "d" } },
    { id: "c2", pupil: "Pojmenuji květ.", level_scale: "jctu" as const, scale: { J: "a", C: "b", T: "c", U: "d" } },
  ],
};

describe("pupil's version of a sheet", () => {
  it("keeps the shared texts without an individualization", () => {
    expect(pupilTemplate(shared, null)).toEqual({ ...shared, individual: false });
  });

  it("lays the approved goal, wording and step sentences over the shared ones", () => {
    const t = pupilTemplate(shared, {
      student_id: "s1",
      lesson_id: "l1",
      goal_pupil: "Učím se ukázat kořen a list.",
      criteria: [{ criterion_id: "c1", pupil_text: "Ukážu kořen na obrázku.", scale_texts: { T: "Ukážu ho sám.", U: "" } }],
    });
    expect(t.individual).toBe(true);
    expect(t.goal).toBe("Učím se ukázat kořen a list.");
    expect(t.criteria[0]).toMatchObject({ pupil: "Ukážu kořen na obrázku.", scale: { J: "a", T: "Ukážu ho sám.", U: "d" } });
    expect(t.criteria[1].pupil).toBe("Pojmenuji květ.");
  });
});

describe("sheet codes", () => {
  it("puts the code in a URL and reads it back", () => {
    const url = sheetUrl("abc123def456", "https://formativko.cz");
    expect(url).toBe("https://formativko.cz/q/abc123def456");
    expect(codeFromQr(url)).toBe("abc123def456");
    expect(codeFromQr("nesmysl")).toBeNull();
  });

  it("keys sheets independent of lesson order", () => {
    expect(sheetKey("s", ["b", "a"])).toBe(sheetKey("s", ["a", "b"]));
  });
});

describe("progress book pages", () => {
  const l = (id: string, topic: string) => ({ id, topic });

  it("puts two lessons on a page and ends every topic with one lesson and the goal box", () => {
    const pages = bookPages([l("1", "A"), l("2", "A"), l("3", "A"), l("4", "A"), l("5", "B")]);
    expect(pages.map((p) => [p.topic, p.lessons.map((x) => x.id), p.topicEnd])).toEqual([
      ["A", ["1", "2"], false],
      ["A", ["3"], false],
      ["A", ["4"], true],
      ["B", ["5"], true],
    ]);
  });

  it("keeps three lessons of a topic on two pages", () => {
    expect(bookPages([l("1", "A"), l("2", "A"), l("3", "A")]).map((p) => p.lessons.length)).toEqual([2, 1]);
  });
});

describe("choosing lessons for the book and the map", () => {
  const base = { subject: "Prvouka", subject_id: "p", topic: "Rostliny", position: 1, lessonStatus: "ready", added_at: "2026-09-01T10:00:00Z" };
  const lessons = [
    { ...base, title: "Listy", month: "říjen", position: 2 },
    { ...base, title: "Kořen", month: "září", position: 1 },
    { ...base, title: "Návrh", month: "září", lessonStatus: "draft" },
    { ...base, title: "Zima", month: "únor" },
    { ...base, title: "Čísla", subject: "Matematika", subject_id: "m", month: "září" },
    { ...base, title: "Nová", month: "listopad", added_at: "2026-11-20T08:00:00Z" },
  ];

  it("leaves drafts out and orders by subject, month and position", () => {
    expect(chooseLessons(lessons, { monthOrder }).map((x) => x.title)).toEqual(["Čísla", "Kořen", "Listy", "Nová", "Zima"]);
  });

  it("filters by subject, term months and the date lessons were added", () => {
    const first = ["září", "říjen", "listopad", "prosinec", "leden"];
    expect(chooseLessons(lessons, { subjectId: "p", months: first, monthOrder }).map((x) => x.title)).toEqual(["Kořen", "Listy", "Nová"]);
    expect(chooseLessons(lessons, { from: "2026-11-01", monthOrder }).map((x) => x.title)).toEqual(["Nová"]);
  });
});

describe("island map", () => {
  it("places islands inside the poster in reading order", () => {
    const pts = islandPositions(6, 4);
    expect([4, 6, 10].map(islandsPerRow)).toEqual([4, 3, 4]);
    expect(pts).toHaveLength(6);
    for (const p of pts) {
      expect(p.x).toBeGreaterThan(0);
      expect(p.x).toBeLessThan(100);
      expect(p.y).toBeGreaterThan(0);
      expect(p.y).toBeLessThan(100);
    }
    // First row left to right, second row right to left.
    expect(pts[1].x).toBeGreaterThan(pts[0].x);
    expect(pts[5].x).toBeLessThan(pts[4].x);
  });

  it("uses the shortened island text, else the pupil goal", () => {
    expect(islandText({ island_text: " Kořeny ", title: "L" }, "Učím se…")).toBe("Kořeny");
    expect(islandText({ island_text: "", title: "L" }, "Učím se…")).toBe("Učím se…");
    expect(islandText({ title: "L" }, null)).toBe("L");
  });
});
