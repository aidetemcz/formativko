import { describe, expect, it } from "vitest";
import { filterPlans, lessonsLabel, reusedPlanName, subjectCounts, subjectCountsLabel } from "./plans";

const rows = [
  { id: "1", name: "Zlomky", subject: "Matematika", className: "7.B", lessons: 8 },
  { id: "2", name: "Čtení s porozuměním", subject: "Český jazyk", className: "3.A", lessons: 1 },
  { id: "3", name: "Algoritmy", subject: "Informatika", className: "7.B", lessons: 0 },
];

describe("filterPlans", () => {
  it("sorts by subject, class and name", () => {
    expect(filterPlans(rows, "").map((r) => r.id)).toEqual(["2", "3", "1"]);
  });
  it("searches name, subject and class without accents", () => {
    expect(filterPlans(rows, "cteni").map((r) => r.id)).toEqual(["2"]);
    expect(filterPlans(rows, "7.b").map((r) => r.id)).toEqual(["3", "1"]);
    expect(filterPlans(rows, "matem").map((r) => r.id)).toEqual(["1"]);
  });
});

describe("helpers", () => {
  it("names a reused plan by subject and class", () => {
    expect(reusedPlanName("Matematika", "8.B")).toBe("Matematika 8.B");
    expect(reusedPlanName(undefined, "8.B")).toBe("8.B");
  });
  it("counts lessons in Czech", () => {
    expect(lessonsLabel(1)).toBe("1 lekce");
    expect(lessonsLabel(3)).toBe("3 lekce");
    expect(lessonsLabel(5)).toBe("5 lekcí");
  });
});

describe("subjectCounts", () => {
  it("counts plans and lessons per subject, lessons without a plan included", () => {
    const c = subjectCounts([{ subject_id: "m" }], [{ subject_id: "m" }, { subject_id: "m" }, { subject_id: "m" }, { subject_id: null }]);
    expect(subjectCountsLabel(c.get("m"))).toBe("1 plán · 3 lekce");
    expect(subjectCountsLabel(c.get("x"))).toBe("0 plánů · 0 lekcí");
  });
});
