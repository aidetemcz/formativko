import { describe, expect, it } from "vitest";
import {
  buildTimeline,
  competencesOnJourney,
  criteriaToImprove,
  masteredCriteria,
  matchCompetence,
  type CompetenceCategory,
  type JourneyPlacement,
} from "./journey";

const KK: CompetenceCategory[] = [
  { code: "KKU", name: "Klíčová kompetence k učení", parts: [{ code: "USU", name: "Umění se učit" }] },
  { code: "KKK", name: "Klíčová kompetence komunikační", parts: [] },
  { code: "KOS", name: "Klíčová kompetence osobnostní a sociální", parts: [] },
  { code: "KRP", name: "Klíčová kompetence k řešení problémů", parts: [] },
  { code: "KDI", name: "Klíčová kompetence digitální", parts: [] },
];

const crit = (id: string, n: number, scale: "jctu" | "eduvia" = "jctu") => ({
  id,
  teacher_text: `K${n}`,
  pupil_text: `Umím ${n}`,
  description: "",
  level_scale: scale,
  position: n,
  sort_order: n - 1,
});

const placement = (id: string, taught_on: string | null, competences: string[], criteria = [crit(`${id}1`, 1), crit(`${id}2`, 2)]): JourneyPlacement => ({
  class_id: "k1",
  taught_on,
  classes: { name: "3.A" },
  lessons: {
    id,
    title: `Lekce ${id}`,
    month: "říjen",
    topic: "",
    concept_ids: [],
    subjects: { name: "Prvouka" },
    lesson_goals: [{ educational_goals: { title: "Cíl", pupil_text: "Učím se", mk_level: 3, competences: competences.map((name) => ({ name })), evaluation_criteria: criteria } }],
  },
});

const placements = [placement("b", "2026-10-10", ["Kompetence komunikativní"]), placement("a", "2026-09-20", ["Kompetence k učení", "Průřezové téma: Mediální výchova"])];
const levels = [
  { criterion_id: "a1", source: "teacher", level: "C" as const, assessed_at: "2026-09-20" },
  { criterion_id: "a1", source: "teacher", level: "T" as const, assessed_at: "2026-09-25" },
  { criterion_id: "a1", source: "self_qr", level: "U" as const, assessed_at: "2026-09-20" },
  { criterion_id: "b1", source: "teacher", level: "J" as const, assessed_at: "2026-10-10" },
];
const proofs = [{ id: "p1", title: "Nákres", type: "camera", date: "2026-09-20", lesson_id: "a" }];

describe("learning journey", () => {
  const timeline = buildTimeline(placements, levels, proofs);

  it("orders taught lessons by date with the latest teacher and own level", () => {
    expect(timeline.map((l) => l.id)).toEqual(["a", "b"]);
    expect(timeline[0].criteria[0]).toMatchObject({ teacher: "T", self: "U" });
    expect(timeline[0].proofs.map((p) => p.id)).toEqual(["p1"]);
  });

  it("splits what the pupil masters from where to move on", () => {
    expect(masteredCriteria(timeline).map((c) => c.id)).toEqual(["a1"]);
    expect(criteriaToImprove(timeline).map((c) => c.id)).toEqual(["b1"]);
  });

  it("counts mastery on Eduvia from A", () => {
    const t = buildTimeline(
      [placement("e", "2026-09-01", [], [crit("e1", 1, "eduvia"), crit("e2", 2, "eduvia")])],
      [
        { criterion_id: "e1", source: "teacher", level: "BP", assessed_at: "2026-09-01" },
        { criterion_id: "e2", source: "teacher", level: "A", assessed_at: "2026-09-01" },
      ],
      [],
    );
    expect(masteredCriteria(t).map((c) => c.id)).toEqual(["e2"]);
  });

  it("maps goal competences, also by their 2021 names, and ignores cross-curricular themes", () => {
    expect(matchCompetence("Kompetence k učení", KK)?.code).toBe("KKU");
    expect(matchCompetence("Kompetence komunikativní", KK)?.code).toBe("KKK");
    expect(matchCompetence("Kompetence sociální a personální", KK)?.code).toBe("KOS");
    expect(matchCompetence("KRP – řešení problémů", KK)?.code).toBe("KRP");
    expect(matchCompetence("Průřezové téma: Mediální výchova", KK)).toBeNull();
  });

  it("shows which lessons developed each competence, not a score", () => {
    const comps = competencesOnJourney(timeline, KK);
    expect(comps.find((c) => c.category.code === "KKU")!.lessons.map((l) => l.id)).toEqual(["a"]);
    expect(comps.find((c) => c.category.code === "KKK")!.lessons.map((l) => l.id)).toEqual(["b"]);
    expect(comps.find((c) => c.category.code === "KDI")!.lessons).toEqual([]);
  });
});
