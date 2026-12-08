import { describe, expect, it } from "vitest";
import { didacticsGuidance, findMethod, findMethods, handbookFor, methodCards, minGrade } from "./didactics.js";
import { lessonFlowPrompt } from "./prompts.js";

describe("didaktický rádce: catalogue of methods and handbook", () => {
  it("reads every method of the catalogue with its fields", () => {
    const cards = methodCards();
    expect(cards).toHaveLength(87);
    for (const m of cards) {
      expect(m.phase && m.form && m.time && m.age && m.what).toBeTruthy();
    }
    expect(cards.find((m) => m.name === "INSERT")?.category).toBe("Metody práce s textem");
  });

  it("filters by phase, social form and grade", () => {
    const reflection = findMethods({ phase: "R" }, 100).map((m) => m.name);
    expect(reflection).toContain("Pětilístek (cinquain)");
    // "Evokace, někdy i Reflexe" counts for reflection; Alfa box is evocation only.
    expect(reflection).toContain("Brainstorming (klasický)");
    expect(reflection).not.toContain("Alfa box");
    expect(findMethods({ form: "dvojice" }, 100).map((m) => m.name)).toContain("Think-pair-share");
    // Šest klobouků is recommended from the 5th grade.
    expect(findMethods({ grade: 2 }, 100).map((m) => m.name)).not.toContain("Šest klobouků (De Bono)");
    expect(minGrade("Od 1. stupně ZŠ (jednoduchá pozorování), plně od 5. ročníku")).toBe(1);
    expect(findMethods({ query: "tiší žáci" }).length).toBeGreaterThan(0);
  });

  it("finds a method by a teacher's name for it", () => {
    expect(findMethod("jigsaw")?.name).toBe("Skládačka (Jigsaw)");
    expect(findMethod("think pair share")?.name).toBe("Think-pair-share");
    expect(findMethod("insert")?.text).toContain("**Postup:**");
    expect(findMethod("frontální výklad")).toBeNull();
  });

  it("gives handbook sections and the authors' guidance", () => {
    expect(handbookFor("reflexe vynechávají")[0].title).toContain("Reflexe");
    const guidance = didacticsGuidance();
    expect(guidance).toContain("Jak má AI asistent katalog používat");
    expect(guidance).toContain("Závěrečná poznámka pro AI asistenta");
  });

  it("gives assistant 06 the methods by phase, to name them as the catalogue does", () => {
    const { system } = lessonFlowPrompt({ title: "Zlomky", goal: "Žák porovná zlomky.", criteria: [], minutes: 45 } as never);
    expect(system).toContain("Aktivizační metody podle fází E-U-R");
    expect(system).toContain("Lístečková metoda");
  });
});
