import { describe, expect, it } from "vitest";
import { classRows, lastActivityLabel, searchClasses, type ClassListInput } from "./classList";

const input: ClassListInput = {
  classes: [
    { id: "c2", name: "Druhá" },
    { id: "c7", name: "7.B" },
  ],
  pupils: [
    { class_id: "c2", student: { id: "s1", first_name: "Tereza", last_name: "Matoušková" } },
    { class_id: "c2", student: { id: "s2", first_name: "Adam", last_name: "Bílý" } },
    { class_id: "c7", student: { id: "s3", first_name: "Matěj", last_name: "Novák" } },
  ],
  subjects: [
    { class_id: "c2", name: "Matematika" },
    { class_id: "c2", name: "Prvouka" },
    { class_id: "c2", name: "Matematika" },
    { class_id: "c7", name: "Fyzika" },
  ],
  taught: [
    { class_id: "c2", lesson_id: "l1", at: "2026-12-01" },
    { class_id: "c2", lesson_id: "l2", at: "2026-12-08" },
    { class_id: "c7", lesson_id: "l1", at: "2026-12-02" },
  ],
  evidence: [
    { lesson_id: "l1", student_id: "s1", at: "2026-12-10T10:00:00Z" },
    // A pupil of another class does not count for Druhá's lesson l2.
    { lesson_id: "l2", student_id: "s3", at: "2026-12-09T10:00:00Z" },
  ],
};

describe("classes page", () => {
  it("counts pupils, subjects, taught lessons and those with evidence per class", () => {
    const [seven, second] = classRows(input);
    expect(second).toMatchObject({ name: "Druhá", pupils: 2, subjects: ["Matematika", "Prvouka"], taught: 2, withEvidence: 1, lastActivity: "2026-12-10T10:00:00Z" });
    expect(seven).toMatchObject({ name: "7.B", pupils: 1, taught: 1, withEvidence: 0, lastActivity: "2026-12-02" });
  });

  it("finds classes by name, subject and pupil, without accents, and says why", () => {
    const rows = classRows(input);
    const hits = searchClasses(rows, input, "mat");
    expect(hits.pupils.map((p) => `${p.name} ${p.className}`)).toEqual(["Matěj Novák 7.B", "Tereza Matoušková Druhá"]);
    expect(hits.classes.map((c) => [c.row.name, c.reasons])).toEqual([
      ["7.B", ["žák Matěj Novák"]],
      ["Druhá", ["předmět Matematika", "žák Tereza Matoušková"]],
    ]);
    expect(searchClasses(rows, input, "druha").classes.map((c) => c.row.name)).toEqual(["Druhá"]);
    expect(searchClasses(rows, input, "").classes).toHaveLength(2);
  });

  it("labels the last activity", () => {
    const today = new Date(2026, 11, 11);
    expect(lastActivityLabel("2026-12-11T08:00:00", today)).toBe("dnes");
    expect(lastActivityLabel("2026-12-10", today)).toBe("včera");
    expect(lastActivityLabel("2026-12-02", today)).toBe("2. 12.");
    expect(lastActivityLabel(null, today)).toBe("–");
  });
});
